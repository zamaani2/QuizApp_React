import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { useState } from 'react';
import { Modal } from './Modal';

describe('Modal Primitive', () => {
  it('does not render when isOpen is false', () => {
    render(
      <Modal isOpen={false} onClose={vi.fn()} title="Test Modal">
        Modal Content
      </Modal>
    );
    expect(screen.queryByText('Test Modal')).not.toBeInTheDocument();
  });

  it('renders modal dialog when isOpen is true', () => {
    render(
      <Modal
        isOpen={true}
        onClose={vi.fn()}
        title="Test Modal"
        description="Review the changes before saving."
        footer={<button type="button">Save</button>}
      >
        <p>Modal Body Content</p>
      </Modal>
    );
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAccessibleName('Test Modal');
    expect(dialog).toHaveAccessibleDescription('Review the changes before saving.');
    expect(screen.getByText('Test Modal')).toBeInTheDocument();
    expect(screen.getByText('Review the changes before saving.')).toBeInTheDocument();
    expect(screen.getByText('Modal Body Content')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save/i })).toBeInTheDocument();
  });

  it('calls onClose when close button is clicked', () => {
    const handleClose = vi.fn();
    render(
      <Modal isOpen={true} onClose={handleClose} title="Test Modal">
        Content
      </Modal>
    );
    fireEvent.click(screen.getByLabelText(/close/i));
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('calls onClose when Escape key is pressed', () => {
    const handleClose = vi.fn();
    render(
      <Modal isOpen={true} onClose={handleClose} title="Test Modal">
        Content
      </Modal>
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('traps focus and returns it to the opener when closed', () => {
    const ModalHarness = () => {
      const [isOpen, setIsOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setIsOpen(true)}>Open modal</button>
          <Modal isOpen={isOpen} onClose={() => setIsOpen(false)} title="Accessible modal" footer={<button type="button">Save</button>}>
            Modal body
          </Modal>
        </>
      );
    };

    render(<ModalHarness />);
    const opener = screen.getByRole('button', { name: 'Open modal' });
    opener.focus();
    fireEvent.click(opener);

    const closeButton = screen.getByRole('button', { name: 'Close' });
    const saveButton = screen.getByRole('button', { name: 'Save' });
    expect(document.activeElement).toBe(closeButton);

    saveButton.focus();
    fireEvent.keyDown(saveButton, { key: 'Tab' });
    expect(document.activeElement).toBe(closeButton);

    fireEvent.click(closeButton);
    expect(document.activeElement).toBe(opener);
  });

  it('returns focus inside the modal when Tab starts from outside', () => {
    render(
      <>
        <button type="button">Outside control</button>
        <Modal isOpen onClose={vi.fn()} title="Accessible modal">
          Modal body
        </Modal>
      </>,
    );

    const outsideControl = screen.getByRole('button', { name: 'Outside control' });
    const closeButton = screen.getByRole('button', { name: 'Close' });
    outsideControl.focus();

    fireEvent.keyDown(outsideControl, { key: 'Tab' });
    expect(document.activeElement).toBe(closeButton);
  });
});
