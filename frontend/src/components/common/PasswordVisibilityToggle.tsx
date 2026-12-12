import { AppIcon } from './AppIcon';

interface PasswordVisibilityToggleProps {
  inputId: string;
  passwordLabel: string;
  visible: boolean;
  onToggle: () => void;
  className: string;
}

export function PasswordVisibilityToggle({
  inputId,
  passwordLabel,
  visible,
  onToggle,
  className,
}: PasswordVisibilityToggleProps) {
  return (
    <button
      type="button"
      className={className}
      aria-label={`${visible ? 'Hide' : 'Show'} ${passwordLabel.toLowerCase()}`}
      aria-pressed={visible}
      aria-controls={inputId}
      onClick={onToggle}
    >
      <AppIcon name={visible ? 'eyeOff' : 'eye'} />
    </button>
  );
}
