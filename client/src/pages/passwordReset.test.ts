import { describe, expect, it } from 'vitest';
import { forgotView, lifetimeText, newPasswordProblem, resendLeft, resetView } from './passwordReset';

describe('forgotView', () => {
  it('shows the form, then the sent note', () => {
    expect(forgotView(true, null)).toBe('form');
    expect(forgotView(true, 'eduard')).toBe('sent');
  });
  it('sends people to the admin when the server has no email', () => {
    expect(forgotView(false, null)).toBe('mail-off');
    expect(forgotView(false, 'eduard')).toBe('mail-off');
  });
});

describe('resetView', () => {
  it('checks the link first', () => {
    expect(resetView({ isPending: true, isError: false })).toBe('checking');
    expect(resetView({ isPending: false, isError: false })).toBe('form');
    expect(resetView({ isPending: false, isError: true })).toBe('expired');
  });
});

describe('resendLeft', () => {
  it('counts down a minute', () => {
    expect(resendLeft(null)).toBe(0);
    expect(resendLeft(1000, 1000)).toBe(60);
    expect(resendLeft(1000, 31_500)).toBe(30);
    expect(resendLeft(1000, 62_000)).toBe(0);
  });
});

describe('newPasswordProblem', () => {
  it('checks the rules and the repeat', () => {
    expect(newPasswordProblem('', '', '^.{5,}$')).toBe('Type a new password.');
    expect(newPasswordProblem('abc', 'abc', '^.{5,}$')).toMatch(/rules/);
    expect(newPasswordProblem('abcdef', 'abcdeg', '^.{5,}$')).toMatch(/match/);
    expect(newPasswordProblem('abcdef', 'abcdef', '^.{5,}$')).toBeNull();
    expect(newPasswordProblem('abcdef', 'abcdef', '(')).toBeNull();
  });
});

describe('lifetimeText', () => {
  it('reads well', () => {
    expect(lifetimeText(3600)).toBe('1 hour');
    expect(lifetimeText(7200)).toBe('2 hours');
    expect(lifetimeText(1800)).toBe('30 minutes');
  });
});
