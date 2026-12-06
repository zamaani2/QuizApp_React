from dataclasses import dataclass
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from fractions import Fraction
import math
import multiprocessing
import re

import sympy

from .base import GradeResult, QuestionType

MAX_MATH_INPUT_LENGTH = 500
MAX_NUMERIC_INPUT_LENGTH = 200
MAX_EXPR_DEPTH = 25
MAX_EXPONENT = 100
MAX_BASE_INT_FOR_POWER = 1_000_000
DEFAULT_SYMPY_TIMEOUT_SECONDS = 2.0


class UnsafeMathInputError(ValueError):
    """Raised when a math input contains forbidden or unsafe syntax."""


class MathEvaluationTimeoutError(TimeoutError):
    """Raised when symbolic equivalence checking exceeds its time limit."""


FORBIDDEN_IDENTIFIERS = frozenset({
    "import",
    "eval",
    "exec",
    "compile",
    "open",
    "lambda",
    "class",
    "globals",
    "locals",
    "builtins",
    "getattr",
    "setattr",
    "delattr",
    "breakpoint",
    "input",
    "print",
    "os",
    "sys",
    "subprocess",
    "true",
    "false",
    "none",
})

ALLOWED_SYMPY_FUNCTIONS = {
    "sin": (sympy.sin, 1),
    "cos": (sympy.cos, 1),
    "tan": (sympy.tan, 1),
    "csc": (sympy.csc, 1),
    "sec": (sympy.sec, 1),
    "cot": (sympy.cot, 1),
    "asin": (sympy.asin, 1),
    "acos": (sympy.acos, 1),
    "atan": (sympy.atan, 1),
    "arcsin": (sympy.asin, 1),
    "arccos": (sympy.acos, 1),
    "arctan": (sympy.atan, 1),
    "sinh": (sympy.sinh, 1),
    "cosh": (sympy.cosh, 1),
    "tanh": (sympy.tanh, 1),
    "sqrt": (sympy.sqrt, 1),
    "cbrt": (sympy.cbrt, 1),
    "abs": (sympy.Abs, 1),
    "ln": (sympy.log, 1),
    "log": (sympy.log, (1, 2)),
    "exp": (sympy.exp, 1),
    "floor": (sympy.floor, 1),
    "ceil": (sympy.ceiling, 1),
    "ceiling": (sympy.ceiling, 1),
}

ALLOWED_CONSTANTS = {
    "pi": sympy.pi,
    "e": sympy.E,
}

ALLOWED_GREEK_SYMBOLS = frozenset({
    "theta",
    "alpha",
    "beta",
    "gamma",
    "delta",
    "phi",
    "omega",
    "sigma",
    "mu",
    "rho",
})

_UNICODE_MATH_REPLACEMENTS = (
    ("\u2212", "-"),
    ("\u00d7", "*"),
    ("\u00b7", "*"),
    ("\u22c5", "*"),
    ("\u00f7", "/"),
    ("\u03c0", " pi "),
    ("\u03b8", " theta "),
    ("\u03b1", " alpha "),
    ("\u03b2", " beta "),
    ("\u03b3", " gamma "),
    ("\u00b2", "^(2)"),
    ("\u00b3", "^(3)"),
)

_FORBIDDEN_SUBSTRINGS = (
    "__",
    ";",
    "'",
    '"',
    "`",
    "[",
    "]",
    "\n",
    "\r",
    "\x00",
    "$",
    "@",
    "~",
    "!",
    "?",
    "<",
    ">",
    "&",
    "|",
    "\\",
)

_LEADING_NUMERIC_RE = re.compile(
    r"^\s*("
    r"[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?"
    r"(?:\s*/\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)?"
    r")(?:\s*(.*))?$"
)

_SIMPLE_DECIMAL_RE = re.compile(
    r"^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$"
)

_FRACTION_RE = re.compile(
    r"^\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*/\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*$"
)

# Dimension groups mapped to base unit multipliers (exact Decimal strings)
_UNIT_CONVERSIONS = {
    # Length (base: m)
    "mm": ("length", Decimal("0.001")),
    "cm": ("length", Decimal("0.01")),
    "dm": ("length", Decimal("0.1")),
    "m": ("length", Decimal("1")),
    "km": ("length", Decimal("1000")),
    # Mass (base: kg)
    "mg": ("mass", Decimal("0.000001")),
    "g": ("mass", Decimal("0.001")),
    "kg": ("mass", Decimal("1")),
    "t": ("mass", Decimal("1000")),
    # Time (base: s)
    "ms": ("time", Decimal("0.001")),
    "s": ("time", Decimal("1")),
    "sec": ("time", Decimal("1")),
    "min": ("time", Decimal("60")),
    "mins": ("time", Decimal("60")),
    "h": ("time", Decimal("3600")),
    "hr": ("time", Decimal("3600")),
    "hrs": ("time", Decimal("3600")),
    # Volume (base: L)
    "ml": ("volume", Decimal("0.001")),
    "mL": ("volume", Decimal("0.001")),
    "l": ("volume", Decimal("1")),
    "L": ("volume", Decimal("1")),
    # Area (base: m^2)
    "mm^2": ("area", Decimal("0.000001")),
    "cm^2": ("area", Decimal("0.0001")),
    "m^2": ("area", Decimal("1")),
    "km^2": ("area", Decimal("1000000")),
    # Cubic volume (base: m^3)
    "cm^3": ("volume_cubic", Decimal("0.000001")),
    "m^3": ("volume_cubic", Decimal("1")),
    # Speed (base: m/s)
    "m/s": ("speed", Decimal("1")),
    "km/h": ("speed", Decimal("1000") / Decimal("3600")),
    "km/hr": ("speed", Decimal("1000") / Decimal("3600")),
}

_UNIT_ALIASES = {
    "deg": "deg",
    "°": "deg",
    "degrees": "deg",
    "degree": "deg",
    "m*s^-1": "m/s",
    "ms^-1": "m/s",
    "km*h^-1": "km/h",
    "sec": "s",
    "mins": "min",
    "hr": "h",
    "hrs": "h",
    "mL": "ml",
    "L": "l",
}


@dataclass(frozen=True)
class _Token:
    kind: str
    value: str


def _normalize_latex_input(raw: str) -> str:
    text = raw.strip()
    for src, dst in _UNICODE_MATH_REPLACEMENTS:
        text = text.replace(src, dst)
    text = re.sub(r"\\left\s*([({|])", r"\1", text)
    text = re.sub(r"\\right\s*([)}|])", r"\1", text)
    text = re.sub(r"\\(cdot|times)\b", "*", text)
    text = re.sub(r"\\div\b", "/", text)
    text = re.sub(r"\u221a\s*\(", "sqrt(", text)
    return text


def _tokenize_math(raw: str) -> list[_Token]:
    if not isinstance(raw, str):
        raise UnsafeMathInputError("Expression must be a string.")
    if len(raw) > MAX_MATH_INPUT_LENGTH:
        raise UnsafeMathInputError("Expression exceeds maximum allowed length.")
    text = raw.strip()
    if not text:
        raise ValueError("Expression cannot be empty.")

    # Reject raw backslashes only after normalizing known LaTeX commands.
    for bad in _FORBIDDEN_SUBSTRINGS:
        if bad != "\\" and bad in text:
            raise UnsafeMathInputError(f"Unsupported syntax in expression: {bad!r}")

    normalized = _normalize_latex_input(text)
    tokens: list[_Token] = []
    pos = 0
    length = len(normalized)

    while pos < length:
        ch = normalized[pos]
        if ch.isspace():
            pos += 1
            continue

        if ch.isdigit() or (ch == "." and pos + 1 < length and normalized[pos + 1].isdigit()):
            start = pos
            has_dot = ch == "."
            pos += 1
            while pos < length:
                c = normalized[pos]
                if c.isdigit():
                    pos += 1
                elif c == "." and not has_dot:
                    has_dot = True
                    pos += 1
                else:
                    break
            # Scientific notation only when 'e' is followed by optional sign and digits.
            if pos < length and normalized[pos] in ("e", "E"):
                exp_match = re.match(r"[eE][+-]?\d+", normalized[pos:])
                if exp_match:
                    exp_str = exp_match.group(0)[1:]
                    if abs(int(exp_str)) > MAX_EXPONENT:
                        raise UnsafeMathInputError("Scientific exponent exceeds allowed limit.")
                    pos += len(exp_match.group(0))
            tokens.append(_Token("NUMBER", normalized[start:pos]))
            continue

        if ch == "\\":
            cmd_match = re.match(r"\\([A-Za-z]+)", normalized[pos:])
            if not cmd_match:
                raise UnsafeMathInputError("Invalid LaTeX command.")
            cmd = cmd_match.group(1)
            pos += len(cmd_match.group(0))
            if cmd == "frac":
                tokens.append(_Token("FRAC", "frac"))
            elif cmd == "sqrt":
                tokens.append(_Token("SQRT", "sqrt"))
            elif cmd in ALLOWED_SYMPY_FUNCTIONS:
                tokens.append(_Token("FUNC", cmd))
            elif cmd in ALLOWED_CONSTANTS:
                tokens.append(_Token("CONST", cmd))
            elif cmd in ALLOWED_GREEK_SYMBOLS:
                tokens.append(_Token("SYMBOL", cmd))
            else:
                raise UnsafeMathInputError(f"Unsupported LaTeX command: \\{cmd}")
            continue

        if ch.isalpha():
            start = pos
            pos += 1
            while pos < length and (normalized[pos].isalnum()):
                pos += 1
            ident = normalized[start:pos]
            if ident.lower() in FORBIDDEN_IDENTIFIERS:
                raise UnsafeMathInputError(f"Forbidden identifier: {ident}")
            if ident in ALLOWED_SYMPY_FUNCTIONS:
                tokens.append(_Token("FUNC", ident))
            elif ident in ALLOWED_CONSTANTS:
                tokens.append(_Token("CONST", ident))
            else:
                tokens.append(_Token("SYMBOL", ident))
            continue

        if ch in "+-*/^(){},=":
            tokens.append(_Token(ch, ch))
            pos += 1
            continue

        raise UnsafeMathInputError(f"Unsupported character in expression: {ch!r}")

    if not tokens:
        raise ValueError("Expression cannot be empty.")
    return tokens


class _RestrictedMathParser:
    def __init__(self, tokens: list[_Token]):
        self.tokens = tokens
        self.pos = 0

    def peek(self, offset: int = 0) -> _Token | None:
        idx = self.pos + offset
        if 0 <= idx < len(self.tokens):
            return self.tokens[idx]
        return None

    def consume(self, expected_kind: str | None = None) -> _Token:
        tok = self.peek()
        if tok is None:
            raise ValueError("Unexpected end of expression.")
        if expected_kind is not None and tok.kind != expected_kind:
            raise ValueError(f"Expected {expected_kind}, got {tok.value!r}.")
        self.pos += 1
        return tok

    def parse(self):
        expr = self.parse_expr(0)
        if self.peek() is not None and self.peek().kind == "=":
            self.consume("=")
            rhs = self.parse_expr(0)
            if self.peek() is not None:
                raise ValueError(f"Unexpected token: {self.peek().value!r}")
            return sympy.Eq(expr, rhs)
        if self.peek() is not None:
            raise ValueError(f"Unexpected token: {self.peek().value!r}")
        return expr

    def parse_expr(self, depth: int):
        if depth > MAX_EXPR_DEPTH:
            raise UnsafeMathInputError("Expression nesting exceeds maximum depth.")
        left = self.parse_term(depth + 1)
        while (tok := self.peek()) is not None and tok.kind in ("+", "-"):
            self.consume()
            right = self.parse_term(depth + 1)
            left = left + right if tok.kind == "+" else left - right
        return left

    def _starts_implicit_mul(self) -> bool:
        tok = self.peek()
        return tok is not None and tok.kind in {
            "NUMBER",
            "SYMBOL",
            "CONST",
            "FUNC",
            "FRAC",
            "SQRT",
            "(",
            "{",
        }

    def parse_term(self, depth: int):
        if depth > MAX_EXPR_DEPTH:
            raise UnsafeMathInputError("Expression nesting exceeds maximum depth.")
        left = self.parse_unary(depth + 1)
        while True:
            tok = self.peek()
            if tok is not None and tok.kind in ("*", "/"):
                self.consume()
                right = self.parse_unary(depth + 1)
                if tok.kind == "*":
                    left = left * right
                else:
                    if right == 0:
                        raise ValueError("Division by zero.")
                    left = left / right
            elif self._starts_implicit_mul():
                right = self.parse_unary(depth + 1)
                left = left * right
            else:
                break
        return left

    def parse_unary(self, depth: int):
        if depth > MAX_EXPR_DEPTH:
            raise UnsafeMathInputError("Expression nesting exceeds maximum depth.")
        tok = self.peek()
        if tok is not None and tok.kind in ("+", "-"):
            self.consume()
            operand = self.parse_unary(depth + 1)
            return operand if tok.kind == "+" else -operand
        return self.parse_power(depth + 1)

    def parse_power(self, depth: int):
        if depth > MAX_EXPR_DEPTH:
            raise UnsafeMathInputError("Expression nesting exceeds maximum depth.")
        base = self.parse_primary(depth + 1)
        if (tok := self.peek()) is not None and tok.kind == "^":
            self.consume("^")
            exp = self.parse_unary(depth + 1)
            if isinstance(exp, sympy.Number) and abs(float(exp)) > MAX_EXPONENT:
                raise UnsafeMathInputError("Exponent exceeds allowed limit.")
            if (
                isinstance(base, sympy.Integer)
                and isinstance(exp, sympy.Integer)
                and abs(int(base)) > MAX_BASE_INT_FOR_POWER
                and abs(int(exp)) > 10
            ):
                raise UnsafeMathInputError("Power magnitude exceeds allowed limit.")
            return base ** exp
        return base

    def parse_primary(self, depth: int):
        if depth > MAX_EXPR_DEPTH:
            raise UnsafeMathInputError("Expression nesting exceeds maximum depth.")
        tok = self.peek()
        if tok is None:
            raise ValueError("Unexpected end of expression.")

        if tok.kind == "NUMBER":
            self.consume()
            return sympy.Rational(tok.value)

        if tok.kind == "CONST":
            self.consume()
            return ALLOWED_CONSTANTS[tok.value]

        if tok.kind == "SYMBOL":
            self.consume()
            return sympy.Symbol(tok.value, real=True)

        if tok.kind == "(":
            self.consume("(")
            inner = self.parse_expr(depth + 1)
            self.consume(")")
            return inner

        if tok.kind == "{":
            self.consume("{")
            inner = self.parse_expr(depth + 1)
            self.consume("}")
            return inner

        if tok.kind == "FRAC":
            self.consume("FRAC")
            num = self._parse_braced_or_single(depth + 1)
            den = self._parse_braced_or_single(depth + 1)
            if den == 0:
                raise ValueError("Division by zero.")
            return num / den

        if tok.kind == "SQRT":
            self.consume("SQRT")
            arg = self._parse_braced_or_paren(depth + 1)
            return sympy.sqrt(arg)

        if tok.kind == "FUNC":
            self.consume("FUNC")
            func, arity = ALLOWED_SYMPY_FUNCTIONS[tok.value]
            self.consume("(")
            args = [self.parse_expr(depth + 1)]
            while (nxt := self.peek()) is not None and nxt.kind == ",":
                self.consume(",")
                args.append(self.parse_expr(depth + 1))
            self.consume(")")
            valid_arities = arity if isinstance(arity, tuple) else (arity,)
            if len(args) not in valid_arities:
                raise ValueError(f"Function {tok.value} received wrong number of arguments.")
            return func(*args)

        raise ValueError(f"Unexpected token: {tok.value!r}")

    def _parse_braced_or_single(self, depth: int):
        tok = self.peek()
        if tok is not None and tok.kind == "{":
            self.consume("{")
            val = self.parse_expr(depth + 1)
            self.consume("}")
            return val
        if tok is not None and tok.kind == "(":
            self.consume("(")
            val = self.parse_expr(depth + 1)
            self.consume(")")
            return val
        return self.parse_primary(depth + 1)

    def _parse_braced_or_paren(self, depth: int):
        tok = self.peek()
        if tok is not None and tok.kind == "{":
            self.consume("{")
            val = self.parse_expr(depth + 1)
            self.consume("}")
            return val
        self.consume("(")
        val = self.parse_expr(depth + 1)
        self.consume(")")
        return val


def parse_math_expression(raw: str):
    """Parse a math/LaTeX expression into a SymPy object without ever calling eval."""
    tokens = _tokenize_math(raw)
    return _RestrictedMathParser(tokens).parse()


def _compare_sympy_objects(expected, submitted) -> bool:
    if isinstance(expected, sympy.Eq) or isinstance(submitted, sympy.Eq):
        if not (isinstance(expected, sympy.Eq) and isinstance(submitted, sympy.Eq)):
            return False
        d1 = sympy.simplify(expected.lhs - expected.rhs)
        d2 = sympy.simplify(submitted.lhs - submitted.rhs)
        if d1 == 0 and d2 == 0:
            return True
        if d1 == 0 or d2 == 0:
            return False
        ratio = sympy.simplify(d1 / d2)
        return bool(not ratio.free_symbols and ratio.is_number and ratio != 0)

    if expected == submitted:
        return True
    diff = sympy.simplify(expected - submitted)
    if diff == 0:
        return True
    return expected.equals(submitted) is True


def _compare_math_expressions(expected_raw: str, submitted_raw: str) -> bool:
    expected_expr = parse_math_expression(expected_raw)
    submitted_expr = parse_math_expression(submitted_raw)
    return _compare_sympy_objects(expected_expr, submitted_expr)


def _process_call(connection, function, args):
    try:
        connection.send((True, function(*args)))
    except Exception as error:
        connection.send((False, str(error)))
    finally:
        connection.close()


def _run_with_timeout(function, args: tuple, timeout: float):
    context = multiprocessing.get_context("spawn")
    parent_connection, child_connection = context.Pipe(duplex=False)
    process = context.Process(
        target=_process_call,
        args=(child_connection, function, args),
        daemon=True,
    )
    process.start()
    child_connection.close()
    try:
        if not parent_connection.poll(timeout):
            raise MathEvaluationTimeoutError(
                f"Expression equivalence check exceeded {timeout}s time limit."
            )
        succeeded, result = parent_connection.recv()
        if not succeeded:
            raise ValueError(result)
        return result
    finally:
        parent_connection.close()
        if process.is_alive():
            process.terminate()
        process.join(timeout=0.1)
        if process.is_alive():
            process.kill()
            process.join()
        process.close()


def are_expressions_equivalent(
    expected_raw: str,
    submitted_raw: str,
    timeout: float = DEFAULT_SYMPY_TIMEOUT_SECONDS,
) -> bool:
    """Check symbolic equivalence of two expressions behind the restricted parser with a time limit."""
    return bool(_run_with_timeout(
        _compare_math_expressions,
        (expected_raw, submitted_raw),
        timeout,
    ))


def _canonical_strict_expr(raw: str) -> str:
    text = _normalize_latex_input(raw)
    return re.sub(r"\s+", "", text)


def _normalize_unit(unit: str) -> str:
    cleaned = unit.strip()
    if not cleaned:
        return ""
    cleaned = cleaned.replace("\u00b2", "^2").replace("\u00b3", "^3")
    cleaned = cleaned.replace("\u00b7", "*").replace("\u22c5", "*")
    cleaned = re.sub(r"\s*/\s*", "/", cleaned)
    cleaned = re.sub(r"\s*\^\s*", "^", cleaned)
    cleaned = re.sub(r"\s*\*\s*", "*", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned)
    return _UNIT_ALIASES.get(cleaned, cleaned)


def _split_numeric_and_unit(raw: str) -> tuple[str, str]:
    text = raw.strip()
    if len(text) > MAX_NUMERIC_INPUT_LENGTH:
        raise UnsafeMathInputError("Numeric answer exceeds maximum allowed length.")
    for bad in _FORBIDDEN_SUBSTRINGS:
        if bad in text:
            raise UnsafeMathInputError(f"Unsupported syntax in numeric answer: {bad!r}")
    text = text.replace("\u2212", "-")
    match = _LEADING_NUMERIC_RE.match(text)
    if not match:
        raise UnsafeMathInputError("Invalid numeric format.")
    num_part = match.group(1).strip()
    unit_part = (match.group(2) or "").strip()
    return num_part, unit_part


def _parse_numeric_quantity(
    num_str: str,
    allow_fractions: bool,
) -> tuple[Decimal, Fraction, bool]:
    """Return (decimal_value, exact_fraction, is_fraction_form)."""
    cleaned = num_str.strip()
    if not cleaned:
        raise ValueError("Empty numeric value.")

    frac_match = _FRACTION_RE.match(cleaned)
    if frac_match:
        if not allow_fractions:
            raise ValueError("Fraction form is not permitted in strict matching mode.")
        num_dec = Decimal(frac_match.group(1))
        den_dec = Decimal(frac_match.group(2))
        if den_dec == 0:
            raise ValueError("Division by zero.")
        exact = Fraction(num_dec) / Fraction(den_dec)
        dec_val = Decimal(exact.numerator) / Decimal(exact.denominator)
        return dec_val, exact, True

    if not _SIMPLE_DECIMAL_RE.match(cleaned):
        raise UnsafeMathInputError("Invalid numeric literal.")

    try:
        dec_val = Decimal(cleaned)
    except InvalidOperation as error:
        raise ValueError("Invalid numeric value.") from error
    if not dec_val.is_finite():
        raise ValueError("Numeric value must be finite.")
    return dec_val, Fraction(dec_val), False


def _count_sig_figs(num_str: str) -> int | None:
    cleaned = num_str.strip()
    if not _SIMPLE_DECIMAL_RE.match(cleaned):
        return None
    mantissa = re.split(r"[eE]", cleaned)[0].lstrip("+-")
    has_dot = "." in mantissa
    digits_only = mantissa.replace(".", "")
    if not digits_only:
        return None
    if set(digits_only) == {"0"}:
        # "0" -> 1 sig fig; "0.00" -> 3 sig figs.
        return len(digits_only)
    stripped_leading = digits_only.lstrip("0")
    if has_dot:
        return len(stripped_leading)
    return len(stripped_leading.rstrip("0"))


def _round_to_sig_figs(value: Decimal, sig_figs: int) -> Decimal:
    if value == 0:
        return Decimal(0)
    abs_val = abs(value)
    order = math.floor(abs_val.log10())
    shift = sig_figs - 1 - int(order)
    quant = Decimal(10) ** (-shift)
    return value.quantize(quant, rounding=ROUND_HALF_UP)


def _convert_unit_value(
    value: Decimal,
    submitted_unit: str,
    expected_unit: str,
    strict: bool,
) -> Decimal | None:
    norm_sub = _normalize_unit(submitted_unit)
    norm_exp = _normalize_unit(expected_unit)

    if not norm_exp:
        return value if not norm_sub else None
    if not norm_sub:
        return None
    if norm_sub == norm_exp:
        return value
    if strict:
        return None

    sub_info = _UNIT_CONVERSIONS.get(norm_sub)
    exp_info = _UNIT_CONVERSIONS.get(norm_exp)
    if sub_info and exp_info and sub_info[0] == exp_info[0]:
        return value * (sub_info[1] / exp_info[1])
    return None


class NumericQuestionType(QuestionType):
    key = "numeric"

    def requires_manual_grading(self, question, snapshot):
        config = self.config(snapshot)
        if config.get("value") is not None:
            return False
        legacy = snapshot.get("correct_answer_text", question.correct_answer_text or "")
        return not bool(legacy.strip())

    def validate_config(self, config):
        config = super().validate_config(config)
        raw_value = config.get("raw_value")
        value = config.get("value")
        if value in (None, "") and raw_value not in (None, ""):
            value = raw_value
        if value in (None, "") or isinstance(value, bool):
            raise ValueError("Numeric questions require a valid numeric value.")

        raw_str = str(raw_value if raw_value not in (None, "") else value).strip()
        try:
            dec_val, _, is_fraction = _parse_numeric_quantity(raw_str, allow_fractions=True)
        except ValueError as error:
            raise ValueError(f"Invalid numeric value: {error}") from error

        tolerance_raw = config.get("tolerance", 0)
        if tolerance_raw in (None, ""):
            tolerance_raw = 0
        if isinstance(tolerance_raw, bool):
            raise ValueError("tolerance must be a non-negative number.")
        try:
            tolerance = float(tolerance_raw)
        except (TypeError, ValueError) as error:
            raise ValueError("tolerance must be a valid number.") from error
        if not math.isfinite(tolerance) or tolerance < 0:
            raise ValueError("tolerance must be a finite non-negative number.")

        tolerance_type = str(config.get("tolerance_type", "absolute") or "absolute").strip().lower()
        if tolerance_type not in {"absolute", "relative"}:
            raise ValueError("tolerance_type must be 'absolute' or 'relative'.")

        unit = config.get("unit", "")
        if unit is None:
            unit = ""
        if not isinstance(unit, str) or len(unit.strip()) > 40:
            raise ValueError("unit must be a string up to 40 characters.")
        unit = unit.strip()

        sig_figs_raw = config.get("significant_figures")
        sig_figs = None
        if sig_figs_raw not in (None, ""):
            if isinstance(sig_figs_raw, bool):
                raise ValueError("significant_figures must be a positive integer.")
            try:
                sig_figs = int(sig_figs_raw)
                if isinstance(sig_figs_raw, float) and not sig_figs_raw.is_integer():
                    raise ValueError
            except (TypeError, ValueError) as error:
                raise ValueError("significant_figures must be a positive integer.") from error
            if sig_figs < 1 or sig_figs > 15:
                raise ValueError("significant_figures must be between 1 and 15.")

        matching_mode = str(config.get("matching_mode", "equivalent") or "equivalent").strip().lower()
        if matching_mode not in {"equivalent", "strict"}:
            raise ValueError("matching_mode must be 'equivalent' or 'strict'.")

        return {
            "value": float(dec_val),
            "raw_value": raw_str,
            "is_fraction": is_fraction,
            "tolerance": tolerance,
            "tolerance_type": tolerance_type,
            "unit": unit,
            "significant_figures": sig_figs,
            "matching_mode": matching_mode,
        }

    def validate_answer_data(self, config, answer_data):
        answer_data = super().validate_answer_data(config, answer_data)
        if set(answer_data) - {"text", "value", "unit"}:
            raise ValueError("numeric answers may contain only text, value, and unit.")
        for key in ("text", "value", "unit"):
            if key in answer_data and not isinstance(answer_data[key], str):
                raise ValueError(f"numeric {key} must be a string.")
            if key in answer_data and len(answer_data[key]) > MAX_NUMERIC_INPUT_LENGTH:
                raise ValueError(f"numeric {key} exceeds maximum length.")
        result = {}
        if "text" in answer_data:
            result["text"] = answer_data["text"]
        if "value" in answer_data:
            result["value"] = answer_data["value"]
        if "unit" in answer_data:
            result["unit"] = answer_data["unit"]
        if "text" not in result:
            combined = f"{result.get('value', '').strip()} {result.get('unit', '').strip()}".strip()
            result["text"] = combined
        return result

    def _effective_config(self, question, snapshot):
        config = dict(self.config(snapshot))
        if config.get("value") is not None:
            return config
        legacy = snapshot.get("correct_answer_text", question.correct_answer_text or "")
        if legacy.strip():
            num_part, unit_part = _split_numeric_and_unit(legacy)
            return self.validate_config({"raw_value": num_part, "value": num_part, "unit": unit_part})
        return config

    def _submitted_parts(self, response) -> tuple[str, str]:
        answer_data = getattr(response, "answer_data", None)
        if isinstance(answer_data, dict):
            raw_val = str(answer_data.get("value") or "").strip()
            raw_unit = str(answer_data.get("unit") or "").strip()
            raw_text = str(answer_data.get("text") or "").strip()
            if raw_val:
                if raw_unit:
                    return raw_val, raw_unit
                return _split_numeric_and_unit(raw_val)
            if raw_text:
                num_part, parsed_unit = _split_numeric_and_unit(raw_text)
                return num_part, raw_unit or parsed_unit
            if raw_unit:
                return "", raw_unit
        text = str(getattr(response, "text_answer", "") or "").strip()
        if not text:
            return "", ""
        return _split_numeric_and_unit(text)

    def grade(self, question, response, snapshot):
        marks = snapshot.get("marks", question.marks)
        negative_marks = snapshot.get("negative_marks", question.negative_marks)
        try:
            config = self._effective_config(question, snapshot)
        except ValueError:
            return GradeResult(False, 0)
        if config.get("value") is None:
            return GradeResult(False, 0)

        raw_answer = self._raw_submitted_text(response)
        if not raw_answer:
            return GradeResult(False, 0)

        try:
            num_str, submitted_unit = self._submitted_parts(response)
        except ValueError:
            return self.mark_result(False, marks, negative_marks)

        if not num_str:
            return self.mark_result(False, marks, negative_marks)

        matching_mode = config.get("matching_mode", "equivalent")
        strict = matching_mode == "strict"
        expected_raw = str(config.get("raw_value") if config.get("raw_value") not in (None, "") else config["value"])
        expected_dec, expected_frac, expected_is_frac = _parse_numeric_quantity(
            expected_raw, allow_fractions=True
        )

        try:
            submitted_dec, submitted_frac, submitted_is_frac = _parse_numeric_quantity(
                num_str, allow_fractions=(not strict) or expected_is_frac
            )
        except ValueError:
            return self.mark_result(False, marks, negative_marks)

        if strict and expected_is_frac:
            # Strict mode with a fractional answer key requires matching fraction syntax.
            if not submitted_is_frac:
                return self.mark_result(False, marks, negative_marks)
            if _canonical_strict_expr(num_str) != _canonical_strict_expr(expected_raw):
                return self.mark_result(False, marks, negative_marks)

        expected_unit = config.get("unit", "")
        converted_val = _convert_unit_value(
            submitted_dec, submitted_unit, expected_unit, strict=strict
        )
        if converted_val is None:
            return self.mark_result(False, marks, negative_marks)

        sig_figs = config.get("significant_figures")
        if sig_figs is not None:
            actual_sig_figs = _count_sig_figs(num_str)
            if actual_sig_figs != sig_figs:
                return self.mark_result(False, marks, negative_marks)

        tol_val = Decimal(str(config.get("tolerance", 0) or 0))
        tol_type = config.get("tolerance_type", "absolute")

        if (
            tol_val == 0
            and sig_figs is None
            and not strict
            and _normalize_unit(submitted_unit) == _normalize_unit(expected_unit)
            and (submitted_is_frac or expected_is_frac)
        ):
            is_correct = submitted_frac == expected_frac
            return self.mark_result(is_correct, marks, negative_marks)

        target_dec = _round_to_sig_figs(expected_dec, sig_figs) if (sig_figs is not None and tol_val == 0) else expected_dec
        allowed_tol = abs(expected_dec) * tol_val if tol_type == "relative" else tol_val
        is_correct = abs(converted_val - target_dec) <= allowed_tol
        return self.mark_result(is_correct, marks, negative_marks)

    @staticmethod
    def _raw_submitted_text(response) -> str:
        answer_data = getattr(response, "answer_data", None)
        if isinstance(answer_data, dict):
            text = str(answer_data.get("text") or "").strip()
            if text:
                return text
            val = str(answer_data.get("value") or "").strip()
            unit = str(answer_data.get("unit") or "").strip()
            if val or unit:
                return f"{val} {unit}".strip()
        return str(getattr(response, "text_answer", "") or "").strip()

    def serialize_for_student(self, question, snapshot, answer_order):
        config = self.config(snapshot)
        unit = str(config.get("unit", "") or "")
        student_config = {
            "answer_format": "numeric",
            "requires_unit": bool(unit),
        }
        if config.get("significant_figures") is not None:
            student_config["significant_figures"] = config["significant_figures"]
        return {"choices": [], "config": student_config}

    def serialize_for_review(self, question, response, snapshot, show_correct_answers):
        student_answer = self._raw_submitted_text(response) if response else ""
        correct_answer = None
        if show_correct_answers:
            try:
                config = self._effective_config(question, snapshot)
                val_str = str(config.get("raw_value") if config.get("raw_value") not in (None, "") else config.get("value", ""))
                unit = str(config.get("unit", "") or "").strip()
                correct_answer = f"{val_str} {unit}".strip() if val_str else ""
            except ValueError:
                correct_answer = snapshot.get("correct_answer_text", question.correct_answer_text or "")
        return {
            "student_answer": student_answer,
            "correct_answer": correct_answer,
        }


class MathExpressionQuestionType(QuestionType):
    key = "math_expression"

    def requires_manual_grading(self, question, snapshot):
        return not bool(self.expected_answers(question, snapshot))

    def validate_config(self, config):
        config = super().validate_config(config)
        answers = config.get("accepted_answers", [])
        if isinstance(answers, str):
            answers = [part.strip() for part in answers.split(";") if part.strip()]
        if not isinstance(answers, list) or not all(isinstance(item, str) for item in answers):
            raise ValueError("accepted_answers must be a list of expression strings.")
        cleaned = [item.strip() for item in answers if item.strip()]
        for expr in cleaned:
            try:
                parse_math_expression(expr)
            except ValueError as error:
                raise ValueError(f"Invalid math expression {expr!r}: {error}") from error

        matching_mode = str(config.get("matching_mode", "equivalent") or "equivalent").strip().lower()
        if matching_mode not in {"equivalent", "strict"}:
            raise ValueError("matching_mode must be 'equivalent' or 'strict'.")

        timeout = config.get("timeout_seconds", DEFAULT_SYMPY_TIMEOUT_SECONDS)
        if timeout in (None, ""):
            timeout = DEFAULT_SYMPY_TIMEOUT_SECONDS
        if isinstance(timeout, bool):
            raise ValueError("timeout_seconds must be a positive number.")
        try:
            timeout_val = float(timeout)
        except (TypeError, ValueError) as error:
            raise ValueError("timeout_seconds must be a valid number.") from error
        if not math.isfinite(timeout_val) or timeout_val <= 0 or timeout_val > 10:
            raise ValueError("timeout_seconds must be between 0 and 10 seconds.")

        return {
            "accepted_answers": cleaned,
            "matching_mode": matching_mode,
            "timeout_seconds": timeout_val,
        }

    def validate_answer_data(self, config, answer_data):
        answer_data = super().validate_answer_data(config, answer_data)
        if set(answer_data) - {"text"}:
            raise ValueError("math_expression answers may contain only text.")
        text = answer_data.get("text", "")
        if not isinstance(text, str):
            raise ValueError("math_expression answer must be a string.")
        if len(text) > MAX_MATH_INPUT_LENGTH:
            raise ValueError("math_expression answer exceeds maximum allowed length.")
        return {"text": text}

    def expected_answers(self, question, snapshot):
        config = self.config(snapshot)
        answers = config.get("accepted_answers")
        if answers:
            return [str(item).strip() for item in answers if str(item).strip()]
        legacy = snapshot.get("correct_answer_text", question.correct_answer_text or "")
        return [item.strip() for item in legacy.split(";") if item.strip()]

    @staticmethod
    def _submitted_text(response) -> str:
        answer_data = getattr(response, "answer_data", None)
        if isinstance(answer_data, dict):
            text = answer_data.get("text")
            if isinstance(text, str) and text.strip():
                return text.strip()
        return str(getattr(response, "text_answer", "") or "").strip()

    def grade(self, question, response, snapshot):
        marks = snapshot.get("marks", question.marks)
        negative_marks = snapshot.get("negative_marks", question.negative_marks)
        expected = self.expected_answers(question, snapshot)
        submitted = self._submitted_text(response)
        if not submitted or not expected:
            return GradeResult(False, 0)

        try:
            # Always run through restricted parser first so unsafe inputs are rejected immediately.
            parse_math_expression(submitted)
        except ValueError:
            return self.mark_result(False, marks, negative_marks)

        config = self.config(snapshot)
        matching_mode = config.get("matching_mode", "equivalent")
        timeout = float(config.get("timeout_seconds", DEFAULT_SYMPY_TIMEOUT_SECONDS))

        if matching_mode == "strict":
            canonical_submitted = _canonical_strict_expr(submitted)
            is_correct = any(
                canonical_submitted == _canonical_strict_expr(candidate)
                for candidate in expected
            )
            return self.mark_result(is_correct, marks, negative_marks)

        for candidate in expected:
            try:
                if are_expressions_equivalent(candidate, submitted, timeout=timeout):
                    return self.mark_result(True, marks, negative_marks)
            except (MathEvaluationTimeoutError, ValueError):
                continue
        return self.mark_result(False, marks, negative_marks)

    def serialize_for_student(self, question, snapshot, answer_order):
        return {
            "choices": [],
            "config": {"answer_format": "math_expression"},
        }

    def serialize_for_review(self, question, response, snapshot, show_correct_answers):
        student_answer = self._submitted_text(response) if response else ""
        expected = self.expected_answers(question, snapshot)
        return {
            "student_answer": student_answer,
            "correct_answer": expected if show_correct_answers else None,
        }
