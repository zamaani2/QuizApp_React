from decimal import Decimal, ROUND_CEILING


def passing_marks_for(total_marks, pass_percentage):
    """
    Calculate passing marks for a quiz given total_marks and pass_percentage.
    Uses Decimal and ROUND_CEILING to avoid floating-point precision issues.

    Rules:
    - 50% of 25 -> 13
    - 70% of 10 -> 7
    - 33% of 3  -> 1
    - 0%        -> 0
    - 100%      -> total_marks
    - total_marks <= 0 -> 0
    - pass_percentage <= 0 -> 0
    """
    if not total_marks or total_marks <= 0:
        return 0
    if pass_percentage is None or pass_percentage <= 0:
        return 0

    total_d = Decimal(str(total_marks))
    pct_d = Decimal(str(pass_percentage))

    if pct_d >= Decimal("100"):
        return int(total_d)

    marks = (total_d * pct_d) / Decimal("100")
    passing = int(marks.quantize(Decimal("1"), rounding=ROUND_CEILING))
    return max(0, min(passing, int(total_d)))
