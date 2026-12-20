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
  test('a failed load shows the failure line and a Try again control', () => {
    renderWithCanva(<LoadFailure error={new CanupError('INTERNAL_ERROR', 'boom', 500)} />);
    expect(screen.getByText("Couldn't load billing details.")).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByText(/boom/)).toBeNull();
  });

  test('Try again loads every failed status again', () => {
    renderWithCanva(<LoadFailure error={new CanupError('TRANSPORT_ERROR', 'Failed to fetch')} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(mockRetryFailedQueries).toHaveBeenCalledOnce();
  });

  test('an app CanUp no longer knows says so, with nothing to retry', () => {
    renderWithCanva(<LoadFailure error={new CanupError('APP_NOT_FOUND', 'App not found', 404)} />);
    expect(screen.getByText('This app is no longer available.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  test('failures side by side show one line: one retry covers them all', () => {
    const error = new CanupError('TRANSPORT_ERROR', 'Failed to fetch');
    renderWithCanva(
      <>
        <LoadFailure error={error} />
        <LoadFailure error={error} />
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
