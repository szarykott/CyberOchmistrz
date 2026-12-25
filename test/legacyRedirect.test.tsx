/** @jest-environment jsdom */
import React from 'react';
import { render } from '@testing-library/react';
import { useRouter } from 'next/navigation';
import LegacyRedirect from '../src/app/[...legacyPath]/LegacyRedirect';

jest.mock('next/navigation', () => ({ useRouter: jest.fn() }));

it('should preserve the cruise ID and fragment when opening a Polish bookmark', () => {
  const replace = jest.fn();
  (useRouter as jest.Mock).mockReturnValue({ replace });
  window.history.replaceState(null, '', '/rejsy/edytuj?id=abc#crew');

  render(<LegacyRedirect destination="/cruises/edit" />);

  expect(replace).toHaveBeenCalledWith('/cruises/edit?id=abc#crew');
});
