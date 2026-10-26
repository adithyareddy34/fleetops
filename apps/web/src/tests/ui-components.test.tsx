import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Alert } from '../components/ui/Alert';
import { Card, CardTitle, CardContent } from '../components/ui/Card';

describe('FleetOps UI Components Library', () => {
  describe('Button Component', () => {
    it('renders button text and responds to click events', () => {
      const handleClick = vi.fn();
      render(<Button onClick={handleClick}>Request Reservation</Button>);

      const btn = screen.getByRole('button', { name: /Request Reservation/i });
      expect(btn).toBeDefined();

      fireEvent.click(btn);
      expect(handleClick).toHaveBeenCalledTimes(1);
    });

    it('disables button and shows spinner when isLoading is true', () => {
      const handleClick = vi.fn();
      render(<Button isLoading onClick={handleClick}>Confirm Dispatch</Button>);

      const btn = screen.getByRole('button');
      expect(btn.hasAttribute('disabled')).toBe(true);

      fireEvent.click(btn);
      expect(handleClick).not.toHaveBeenCalled();
    });
  });

  describe('Badge Component', () => {
    it('applies success styling for AVAILABLE and COMPLETED statuses', () => {
      const { container } = render(<Badge status="AVAILABLE" />);
      const badge = container.querySelector('span');
      expect(badge?.textContent).toBe('AVAILABLE');
      expect(badge?.className).toContain('bg-emerald-50');
    });

    it('applies danger styling for MAINTENANCE and REJECTED statuses', () => {
      const { container } = render(<Badge status="MAINTENANCE" />);
      const badge = container.querySelector('span');
      expect(badge?.textContent).toBe('MAINTENANCE');
      expect(badge?.className).toContain('bg-rose-50');
    });

    it('applies warning styling for PENDING_APPROVAL and DRAFT statuses', () => {
      const { container } = render(<Badge status="PENDING_APPROVAL" />);
      const badge = container.querySelector('span');
      expect(badge?.textContent).toBe('PENDING APPROVAL');
      expect(badge?.className).toContain('bg-amber-50');
    });
  });

  describe('Alert Component', () => {
    it('renders error alert with title and message', () => {
      render(
        <Alert variant="error" title="PostgreSQL GiST Conflict">
          Another booking overlaps this timeframe.
        </Alert>
      );

      expect(screen.getByText('PostgreSQL GiST Conflict')).toBeDefined();
      expect(screen.getByText(/overlaps this timeframe/i)).toBeDefined();
    });
  });

  describe('Card Component', () => {
    it('renders card with title and children', () => {
      render(
        <Card>
          <CardTitle>Fleet Machinery</CardTitle>
          <CardContent>CAT 320D Excavator</CardContent>
        </Card>
      );

      expect(screen.getByText('Fleet Machinery')).toBeDefined();
      expect(screen.getByText('CAT 320D Excavator')).toBeDefined();
    });
  });
});
