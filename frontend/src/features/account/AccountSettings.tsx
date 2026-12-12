import { useState, type FormEvent } from 'react';
import { Alert } from '../../components/common/Alert';
import { Button } from '../../components/common/Button';
import { PasswordVisibilityToggle } from '../../components/common/PasswordVisibilityToggle';
import { changePassword } from '../../api/me';
import { useAuth } from '../../auth';
import { ApiError } from '../../types';

export const AccountSettings = () => {
  const { data, refetch } = useAuth();
  const isForcedChange = Boolean(data?.user?.must_change_password);
  const currentPasswordRequired = data?.password_change?.current_password_required ?? true;
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setLoading(true);
    try {
      const response = await changePassword(
        currentPasswordRequired ? currentPassword : '',
        newPassword
      );
      setSuccess(response.message);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      await refetch();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not change password.');
      if (requestError instanceof ApiError && requestError.code === 'CURRENT_PASSWORD_REQUIRED') {
        await refetch();
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="core-card" data-testid="account-settings">
      <div className="core-card__header">
        <h1 className="core-type--heading-5 core-type--weight-bold core-space--margin-bottom-0">Account settings</h1>
      </div>
      <div className="core-card__body">
        <p className="core-text--muted">Change the password you use to sign in.</p>
        {isForcedChange && (
          <Alert variant="warning" className="core-space--margin-bottom-3">
            You must change your temporary password before you can access the application.
          </Alert>
        )}
        {error && <Alert variant="danger">{error}</Alert>}
        {success && <Alert variant="success">{success}</Alert>}
        <form className="directory-form" onSubmit={(event) => void submit(event)}>
          {currentPasswordRequired && (
            <div className="core-field">
              <label className="core-field__label" htmlFor="current-password">Current password</label>
              <div className="core-password-input">
                <input
                  id="current-password"
                  className="core-input"
                  type={showCurrentPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                />
                <PasswordVisibilityToggle
                  inputId="current-password"
                  passwordLabel="Current password"
                  visible={showCurrentPassword}
                  onToggle={() => setShowCurrentPassword((visible) => !visible)}
                  className="core-password-input__toggle"
                />
              </div>
            </div>
          )}
          <div className="core-field">
            <label className="core-field__label" htmlFor="new-password">New password</label>
            <div className="core-password-input">
              <input
                id="new-password"
                className="core-input"
                type={showNewPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
              />
              <PasswordVisibilityToggle
                inputId="new-password"
                passwordLabel="New password"
                visible={showNewPassword}
                onToggle={() => setShowNewPassword((visible) => !visible)}
                className="core-password-input__toggle"
              />
            </div>
          </div>
          <div className="core-field">
            <label className="core-field__label" htmlFor="confirm-new-password">Confirm new password</label>
            <div className="core-password-input">
              <input
                id="confirm-new-password"
                className="core-input"
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
              />
              <PasswordVisibilityToggle
                inputId="confirm-new-password"
                passwordLabel="Confirm new password"
                visible={showConfirmPassword}
                onToggle={() => setShowConfirmPassword((visible) => !visible)}
                className="core-password-input__toggle"
              />
            </div>
          </div>
          <Button type="submit" variant="primary" loading={loading}>Change password</Button>
        </form>
      </div>
    </section>
  );
};
