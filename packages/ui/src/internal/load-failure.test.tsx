import { describe, expect, test as baseTest, vi } from 'vitest';
import { screen, fireEvent, cleanup } from '@testing-library/react';
import { renderWithCanva } from '#test/setup/ui.js';
import { CanupError } from '@canup/contracts';
import { LoadFailure, isAppUnavailable } from './load-failure.js';
import { retryFailedQueries } from './query.js';

vi.mock('./query.js', () => ({ retryFailedQueries: vi.fn() }));

const mockRetryFailedQueries = vi.mocked(retryFailedQueries);

const test = baseTest.extend('_rtl', { auto: true }, async ({}, { onCleanup }) => {
  mockRetryFailedQueries.mockResolvedValue(undefined);
  onCleanup(cleanup);
});

describe('LoadFailure', () => {
  // The line names what failed: an app may sell credits with no subscription
  // at all, and "billing details" would mean nothing to its users.
  test.for([
    ['credits', "Couldn't load your credits."],
    ['billing', "Couldn't load billing details."],
  ] as const)('a failed load of %s says so, with a Try again control', ([subject, line]) => {
    renderWithCanva(
      <LoadFailure subject={subject} error={new CanupError('INTERNAL_ERROR', 'boom', 500)} />,
    );
    expect(screen.getByText(line)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByText(/boom/)).toBeNull();
  });

  test('Try again loads every failed status again', () => {
    renderWithCanva(
      <LoadFailure
        subject="billing"
        error={new CanupError('TRANSPORT_ERROR', 'Failed to fetch')}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(mockRetryFailedQueries).toHaveBeenCalledOnce();
  });

  test('an app CanUp no longer knows says so, with nothing to retry', () => {
    renderWithCanva(
      <LoadFailure
        subject="billing"
        error={new CanupError('APP_NOT_FOUND', 'App not found', 404)}
      />,
    );
    expect(screen.getByText('This app is no longer available.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  // The server's answers for an action the app doesn't have: a slug it doesn't
  // know (404), or one that isn't a valid slug at all (400).
  test.for([
    new CanupError('ACTION_NOT_FOUND', "Action 'genrate' not found", 404),
    new CanupError('VALIDATION_ERROR', 'Invalid action slug', 400),
  ])(
    'an action the app does not have ($code) says the feature is unavailable, with nothing to retry',
    (error) => {
      renderWithCanva(<LoadFailure subject="billing" error={error} />);
      expect(screen.getByText("This feature isn't available.")).toBeTruthy();
      expect(screen.queryByRole('button')).toBeNull();
    },
  );

  test('failures side by side show one line: one retry covers them all', () => {
    const error = new CanupError('TRANSPORT_ERROR', 'Failed to fetch');
    renderWithCanva(
      <>
        <LoadFailure subject="billing" error={error} />
        <LoadFailure subject="billing" error={error} />
      </>,
    );
    expect(screen.getAllByText("Couldn't load billing details.")).toHaveLength(1);
  });

  test.for([
    ['APP_NOT_FOUND', true],
    ['ACTION_NOT_FOUND', false],
    ['TRANSPORT_ERROR', false],
  ] as const)('isAppUnavailable(%s) is %s', ([code, expected]) => {
    expect(isAppUnavailable(new CanupError(code, 'x'))).toBe(expected);
  });
});
