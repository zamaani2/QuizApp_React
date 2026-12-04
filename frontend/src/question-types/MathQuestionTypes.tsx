import React, { useId, useRef, useState } from 'react';
import { MathText } from '../components/common/MathText';
import { formatMathForPreview } from '../utils/mathRender';
import type {
  QuestionTypeEditorProps,
  QuestionTypePlayerProps,
  QuestionTypeReviewProps,
} from './index';

interface KeypadSymbol {
  label: string;
  title: string;
  insert: string;
  cursorOffset?: number;
}

const MATH_KEYPAD_SYMBOLS: KeypadSymbol[] = [
  { label: '+', title: 'Plus', insert: '+' },
  { label: '−', title: 'Minus', insert: '-' },
  { label: '×', title: 'Multiply', insert: '*' },
  { label: '÷', title: 'Divide', insert: '/' },
  { label: 'a/b', title: 'Fraction', insert: '\\frac{}{}', cursorOffset: 6 },
  { label: 'x²', title: 'Squared', insert: '^2' },
  { label: 'xⁿ', title: 'Exponent', insert: '^{}', cursorOffset: 2 },
  { label: '√', title: 'Square root', insert: '\\sqrt{}', cursorOffset: 6 },
  { label: '(', title: 'Left parenthesis', insert: '(' },
  { label: ')', title: 'Right parenthesis', insert: ')' },
  { label: '=', title: 'Equals', insert: '=' },
  { label: 'x', title: 'Variable x', insert: 'x' },
  { label: 'y', title: 'Variable y', insert: 'y' },
  { label: 'π', title: 'Pi', insert: '\\pi' },
  { label: 'sin', title: 'Sine', insert: '\\sin()', cursorOffset: 5 },
  { label: 'cos', title: 'Cosine', insert: '\\cos()', cursorOffset: 5 },
  { label: 'tan', title: 'Tangent', insert: '\\tan()', cursorOffset: 5 },
  { label: 'ln', title: 'Natural logarithm', insert: '\\ln()', cursorOffset: 4 },
];

export interface MathAnswerFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string, persist?: boolean) => void;
  placeholder?: string;
  hint?: string;
  allowKeypad?: boolean;
  defaultKeypadOpen?: boolean;
  ariaInvalid?: boolean;
  ariaDescribedBy?: string;
  dataErrorField?: string;
  onKeyDown?: (event: React.KeyboardEvent<HTMLInputElement>) => void;
}

export const MathAnswerField: React.FC<MathAnswerFieldProps> = ({
  id,
  label,
  value,
  onChange,
  placeholder = 'e.g. x^2 + 1 or \\frac{1}{2}',
  hint,
  allowKeypad = true,
  defaultKeypadOpen = false,
  ariaInvalid,
  ariaDescribedBy,
  dataErrorField,
  onKeyDown,
}) => {
  const [keypadOpen, setKeypadOpen] = useState(defaultKeypadOpen);
  const inputRef = useRef<HTMLInputElement>(null);
  const keypadId = useId();
  const previewText = formatMathForPreview(value);

  function insertSymbol(item: KeypadSymbol) {
    const input = inputRef.current;
    const start = input?.selectionStart ?? value.length;
    const end = input?.selectionEnd ?? start;
    const nextValue = `${value.slice(0, start)}${item.insert}${value.slice(end)}`;
    onChange(nextValue, false);
    const nextCursor = start + (item.cursorOffset ?? item.insert.length);
    requestAnimationFrame(() => {
      if (!input) return;
      input.focus();
      input.setSelectionRange(nextCursor, nextCursor);
    });
  }

  return (
    <div className="math-answer-field">
      <div className="math-answer-field__header">
        <label htmlFor={id} className="core-field__label math-answer-field__label">
          {label}
        </label>
        {allowKeypad && (
          <button
            type="button"
            className="stu-btn-outline math-answer-field__keypad-toggle"
            aria-expanded={keypadOpen}
            aria-controls={keypadId}
            onClick={() => setKeypadOpen((open) => !open)}
          >
            {keypadOpen ? 'Hide symbol keypad' : 'Show symbol keypad'}
          </button>
        )}
      </div>

      {hint && <p className="math-answer-field__hint">{hint}</p>}

      <input
        ref={inputRef}
        id={id}
        type="text"
        className="core-field__input math-answer-field__input"
        value={value}
        placeholder={placeholder}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        data-error-field={dataErrorField}
        onChange={(event) => onChange(event.target.value, false)}
        onBlur={(event) => onChange(event.target.value, true)}
        onKeyDown={onKeyDown}
      />

      {allowKeypad && keypadOpen && (
        <div
          id={keypadId}
          className="math-keypad"
          role="group"
          aria-label="Math symbol keypad"
        >
          {MATH_KEYPAD_SYMBOLS.map((item) => (
            <button
              key={item.title}
              type="button"
              className="math-keypad__key"
              aria-label={`Insert ${item.title}`}
              title={item.title}
              onClick={() => insertSymbol(item)}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      <div
        className="math-answer-field__preview"
        aria-live="polite"
        data-testid="math-live-preview"
      >
        <span className="math-answer-field__preview-label">Preview:</span>
        <span className="math-answer-field__preview-value">
          {previewText ? <MathText text={previewText} /> : <span className="core-text--muted">Nothing entered yet</span>}
        </span>
      </div>
    </div>
  );
};

function splitNumericFallback(raw: string): { value: string; unit: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { value: '', unit: '' };
  const match = trimmed.match(
    /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?(?:\s*\/\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)?)(?:\s*(.*))?$/
  );
  if (!match) return { value: trimmed, unit: '' };
  return {
    value: (match[1] ?? '').trim(),
    unit: (match[2] ?? '').trim(),
  };
}

export const NumericPlayer: React.FC<QuestionTypePlayerProps> = ({
  question,
  response,
  onChange,
}) => {
  const requiresUnit = Boolean(question.config?.requires_unit);
  const sigFigs = question.config?.significant_figures;
  const fallback = splitNumericFallback(
    typeof response.answer_data?.text === 'string'
      ? response.answer_data.text
      : response.text_answer || ''
  );
  const numericValue = typeof response.answer_data?.value === 'string'
    ? response.answer_data.value
    : fallback.value;
  const unitValue = typeof response.answer_data?.unit === 'string'
    ? response.answer_data.unit
    : fallback.unit;

  const emitNumeric = (nextVal: string, nextUnit: string, persist: boolean) => {
    const combined = [nextVal.trim(), nextUnit.trim()].filter(Boolean).join(' ');
    onChange({
      text_answer: combined,
      answer_data: requiresUnit
        ? { text: combined, value: nextVal, unit: nextUnit }
        : { text: nextVal },
    }, persist);
  };

  if (requiresUnit) {
    return (
      <div className="stu-exam-numeric">
        {typeof sigFigs === 'number' && (
          <p className="math-answer-field__hint">
            Give your answer to {sigFigs} significant {sigFigs === 1 ? 'figure' : 'figures'}.
          </p>
        )}
        <div className="stu-exam-numeric__grid">
          <div className="stu-exam-numeric__value-field">
            <label htmlFor={`answer-${question.id}-value`} className="stu-exam-text-answer__label">
              Numeric value
            </label>
            <input
              id={`answer-${question.id}-value`}
              type="text"
              inputMode="decimal"
              className="core-field__input"
              placeholder="e.g. 9.8 or 1/2"
              value={numericValue}
              onChange={(event) => emitNumeric(event.target.value, unitValue, false)}
              onBlur={(event) => emitNumeric(event.target.value, unitValue, true)}
            />
          </div>
          <div className="stu-exam-numeric__unit-field">
            <label htmlFor={`answer-${question.id}-unit`} className="stu-exam-text-answer__label">
              Unit
            </label>
            <input
              id={`answer-${question.id}-unit`}
              type="text"
              className="core-field__input"
              placeholder="e.g. m/s, kg"
              value={unitValue}
              onChange={(event) => emitNumeric(numericValue, event.target.value, false)}
              onBlur={(event) => emitNumeric(numericValue, event.target.value, true)}
            />
          </div>
        </div>
      </div>
    );
  }

  const singleText = typeof response.answer_data?.text === 'string'
    ? response.answer_data.text
    : response.text_answer || '';

  return (
    <div className="stu-exam-numeric">
      <label htmlFor={`answer-${question.id}`} className="stu-exam-text-answer__label">
        Numeric answer
      </label>
      {typeof sigFigs === 'number' && (
        <p className="math-answer-field__hint">
          Give your answer to {sigFigs} significant {sigFigs === 1 ? 'figure' : 'figures'}.
        </p>
      )}
      <input
        id={`answer-${question.id}`}
        type="text"
        inputMode="decimal"
        className="core-field__input"
        placeholder="e.g. 0.5, 1/2, or -12"
        value={singleText}
        onChange={(event) => onChange({
          text_answer: event.target.value,
          answer_data: { text: event.target.value },
        }, false)}
        onBlur={(event) => onChange({
          text_answer: event.target.value,
          answer_data: { text: event.target.value },
        }, true)}
      />
    </div>
  );
};

export const MathExpressionPlayer: React.FC<QuestionTypePlayerProps> = ({
  question,
  response,
  onChange,
}) => {
  const value = typeof response.answer_data?.text === 'string'
    ? response.answer_data.text
    : response.text_answer || '';

  return (
    <MathAnswerField
      id={`answer-${question.id}`}
      label="Mathematical expression"
      value={value}
      onChange={(nextValue, persist) => onChange({
        text_answer: nextValue,
        answer_data: { text: nextValue },
      }, persist)}
    />
  );
};

export const NumericEditor: React.FC<QuestionTypeEditorProps> = ({
  config,
  onChange,
  answerKey,
  onAnswerKeyChange,
  fieldErrors,
  onClearFieldError,
}) => {
  const toleranceType = String(config.tolerance_type || 'absolute');
  const matchingMode = String(config.matching_mode || 'equivalent');
  const unit = String(config.unit || '');
  const tolerance = config.tolerance !== undefined && config.tolerance !== null ? String(config.tolerance) : '0';
  const sigFigs = config.significant_figures !== undefined && config.significant_figures !== null
    ? String(config.significant_figures)
    : '';

  return (
    <div className="question-editor-math-grid">
      <div className="question-editor-field">
        <label className="core-field__label" htmlFor="numeric-value">Expected numeric value *</label>
        <input
          id="numeric-value"
          type="text"
          className="core-field__input"
          placeholder="e.g. 0.5, 1/2, or 3.14"
          value={answerKey}
          aria-invalid={Boolean(fieldErrors?.numeric_value)}
          data-error-field="numeric_value"
          onChange={(event) => {
            onAnswerKeyChange(event.target.value);
            onChange({ ...config, raw_value: event.target.value, value: event.target.value });
            onClearFieldError?.('numeric_value');
          }}
        />
        {fieldErrors?.numeric_value && (
          <span className="question-editor-error" role="alert">{fieldErrors.numeric_value}</span>
        )}
      </div>

      <div className="question-editor-field">
        <label className="core-field__label" htmlFor="numeric-unit">Unit (optional)</label>
        <input
          id="numeric-unit"
          type="text"
          className="core-field__input"
          placeholder="e.g. m/s, kg, cm"
          value={unit}
          onChange={(event) => onChange({ ...config, unit: event.target.value })}
        />
      </div>

      <div className="question-editor-field">
        <label className="core-field__label" htmlFor="numeric-tolerance">Tolerance</label>
        <input
          id="numeric-tolerance"
          type="number"
          min="0"
          step="any"
          className="core-field__input"
          value={tolerance}
          aria-invalid={Boolean(fieldErrors?.numeric_tolerance)}
          data-error-field="numeric_tolerance"
          onChange={(event) => {
            onChange({ ...config, tolerance: event.target.value });
            onClearFieldError?.('numeric_tolerance');
          }}
        />
        {fieldErrors?.numeric_tolerance && (
          <span className="question-editor-error" role="alert">{fieldErrors.numeric_tolerance}</span>
        )}
      </div>

      <div className="question-editor-field">
        <label className="core-field__label" htmlFor="numeric-tolerance-type">Tolerance type</label>
        <select
          id="numeric-tolerance-type"
          className="core-field__select"
          value={toleranceType}
          onChange={(event) => onChange({ ...config, tolerance_type: event.target.value })}
        >
          <option value="absolute">Absolute (±)</option>
          <option value="relative">Relative (fraction, e.g. 0.05 = 5%)</option>
        </select>
      </div>

      <div className="question-editor-field">
        <label className="core-field__label" htmlFor="numeric-sig-figs">Significant figures (optional)</label>
        <input
          id="numeric-sig-figs"
          type="number"
          min="1"
          max="15"
          step="1"
          className="core-field__input"
          placeholder="Leave blank for any"
          value={sigFigs}
          aria-invalid={Boolean(fieldErrors?.numeric_sig_figs)}
          data-error-field="numeric_sig_figs"
          onChange={(event) => {
            onChange({ ...config, significant_figures: event.target.value });
            onClearFieldError?.('numeric_sig_figs');
          }}
        />
        {fieldErrors?.numeric_sig_figs && (
          <span className="question-editor-error" role="alert">{fieldErrors.numeric_sig_figs}</span>
        )}
      </div>

      <div className="question-editor-field">
        <label className="core-field__label" htmlFor="numeric-matching-mode">Matching mode</label>
        <select
          id="numeric-matching-mode"
          className="core-field__select"
          value={matchingMode}
          onChange={(event) => onChange({ ...config, matching_mode: event.target.value })}
        >
          <option value="equivalent">Equivalent forms (e.g. 1/2 and 0.5, unit conversion)</option>
          <option value="strict">Strict match</option>
        </select>
      </div>
    </div>
  );
};

export const MathExpressionEditor: React.FC<QuestionTypeEditorProps> = ({
  config,
  onChange,
  answerKey,
  onAnswerKeyChange,
  fieldErrors,
  onClearFieldError,
}) => {
  const acceptedAnswers = Array.isArray(config.accepted_answers)
    ? (config.accepted_answers as unknown[]).filter((item): item is string => typeof item === 'string')
    : [];
  const matchingMode = String(config.matching_mode || 'equivalent');

  function addAcceptedExpression() {
    const trimmed = answerKey.trim();
    if (!trimmed) return;
    if (!acceptedAnswers.includes(trimmed)) {
      onChange({ ...config, accepted_answers: [...acceptedAnswers, trimmed] });
    }
    onAnswerKeyChange('');
    onClearFieldError?.('math_expressions');
  }

  return (
    <div className="question-editor-field">
      {acceptedAnswers.length > 0 && (
        <div className="question-editor-chip-list">
          {acceptedAnswers.map((expr, index) => (
            <span className="question-editor-chip" key={`${expr}-${index}`}>
              <MathText text={formatMathForPreview(expr)} />
              <span className="core-visually-hidden">{expr}</span>
              <button
                type="button"
                aria-label={`Remove accepted expression ${expr}`}
                onClick={() => onChange({
                  ...config,
                  accepted_answers: acceptedAnswers.filter((_, itemIndex) => itemIndex !== index),
                })}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      <MathAnswerField
        id="math-expression-input"
        label="Accepted expression(s)"
        hint="Enter a mathematical expression (press Enter or click Add expression for multiple accepted forms)."
        value={answerKey}
        ariaInvalid={Boolean(fieldErrors?.math_expressions)}
        dataErrorField="math_expressions"
        onChange={(nextValue) => {
          onAnswerKeyChange(nextValue);
          onClearFieldError?.('math_expressions');
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            addAcceptedExpression();
          }
        }}
      />

      <div>
        <button
          type="button"
          className="core-button core-button--outline-secondary core-button--sm"
          onClick={addAcceptedExpression}
        >
          Add expression
        </button>
      </div>

      {fieldErrors?.math_expressions && (
        <span className="question-editor-error" role="alert">{fieldErrors.math_expressions}</span>
      )}

      <div className="question-editor-field">
        <label className="core-field__label" htmlFor="math-matching-mode">Matching mode</label>
        <select
          id="math-matching-mode"
          className="core-field__select"
          value={matchingMode}
          onChange={(event) => onChange({ ...config, matching_mode: event.target.value })}
        >
          <option value="equivalent">Equivalent expressions (e.g. x+1 and 1+x, 1/2 and 0.5)</option>
          <option value="strict">Strict match (exact form)</option>
        </select>
      </div>
    </div>
  );
};

export const NumericReview: React.FC<QuestionTypeReviewProps> = ({ answer, correctAnswer }) => {
  const answerText = typeof answer === 'string' && answer.trim() ? answer : 'No answer';
  const correctText = typeof correctAnswer === 'string' && correctAnswer.trim() ? correctAnswer : '';
  return (
    <div className="question-review">
      <p className="question-review__answer">
        <strong className="question-review__label">Your answer:</strong> {answerText}
      </p>
      {correctText && (
        <p className="question-review__answer">
          <strong className="question-review__label">Correct answer:</strong> {correctText}
        </p>
      )}
    </div>
  );
};

export const MathExpressionReview: React.FC<QuestionTypeReviewProps> = ({
  answer,
  correctAnswer,
}) => {
  const answerStr = typeof answer === 'string' ? answer.trim() : '';
  const correctList = Array.isArray(correctAnswer)
    ? correctAnswer.map((item) => String(item).trim()).filter(Boolean)
    : typeof correctAnswer === 'string' && correctAnswer.trim()
      ? [correctAnswer.trim()]
      : [];

  return (
    <div className="question-review">
      <p className="question-review__answer">
        <strong className="question-review__label">Your answer:</strong>{' '}
        {answerStr ? <MathText text={formatMathForPreview(answerStr)} /> : 'No answer'}
      </p>
      {correctList.length > 0 && (
        <p className="question-review__answer">
          <strong className="question-review__label">Correct answer:</strong>{' '}
          {correctList.map((expr, index) => (
            <React.Fragment key={`${expr}-${index}`}>
              {index > 0 && ', '}
              <MathText text={formatMathForPreview(expr)} />
            </React.Fragment>
          ))}
        </p>
      )}
    </div>
  );
};
