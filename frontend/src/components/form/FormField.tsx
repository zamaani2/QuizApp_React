import { forwardRef } from 'react';
import type { FC, InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/utils';

export interface FormFieldProps {
  id: string;
  label: string;
  error?: string | string[];
  helperText?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}

export const FormField: FC<FormFieldProps> = ({
  id,
  label,
  error,
  helperText,
  required = false,
  children,
  className = '',
}) => {
  const errorMsg = Array.isArray(error) ? error[0] : error;

  return (
    <div className={`core-field ${className}`.trim()}>
      <label htmlFor={id} className="core-field__label">
        {label}
        {required && <span className="core-field__required">*</span>}
      </label>
      {children}
      {helperText && !errorMsg && <div className="core-field__helper">{helperText}</div>}
      {errorMsg && (
        <div className="core-field__error" role="alert">
          {errorMsg}
        </div>
      )}
    </div>
  );
};

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  error?: boolean | string | string[];
}

export type TextInputProps = InputProps;

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ error, className, ...rest }, ref) => {
    const isInvalid = Boolean(error);
    return (
      <input
        {...rest}
        ref={ref}
        aria-invalid={isInvalid || undefined}
        className={cn(
          'core-input min-h-10 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none',
          isInvalid && 'core-input--invalid border-danger focus-visible:ring-danger/30',
          className,
        )}
      />
    );
  },
);
Input.displayName = 'Input';

export const TextInput: FC<TextInputProps> = (props) => <Input {...props} />;

export interface SelectInputProps extends SelectHTMLAttributes<HTMLSelectElement> {
  error?: boolean | string | string[];
}

export const SelectInput: FC<SelectInputProps> = ({ error, className = '', children, ...rest }) => {
  const isInvalid = Boolean(error);
  return (
    <select
      className={`core-select ${isInvalid ? 'core-input--invalid' : ''} ${className}`.trim()}
      {...rest}
    >
      {children}
    </select>
  );
};

export interface TextareaInputProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  error?: boolean | string | string[];
}

export const TextareaInput: FC<TextareaInputProps> = ({ error, className = '', ...rest }) => {
  const isInvalid = Boolean(error);
  return (
    <textarea
      className={`core-textarea ${isInvalid ? 'core-input--invalid' : ''} ${className}`.trim()}
      {...rest}
    />
  );
};
