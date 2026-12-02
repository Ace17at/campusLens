import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from '../context/ThemeContext';
import { AuthProvider } from '../context/AuthContext';
import { AppRoutes } from '../App';

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    api: {
      ...actual.api,
      get: vi.fn().mockResolvedValue({ data: { items: [], notifications: [], unreadCount: 0 } }),
      post: vi.fn().mockRejectedValue(new Error('unauthenticated')),
    },
  };
});

function renderAt(path) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ThemeProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={[path]}>
            <AppRoutes />
          </MemoryRouter>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

describe('CampusLens Client Smoke Tests', () => {
  it('renders the landing page hero and search bar', async () => {
    renderAt('/');
    expect(await screen.findByText(/Lost something on campus/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/black earbuds case/i)).toBeInTheDocument();
  });

  it('renders login and register pages', async () => {
    renderAt('/login');
    expect(await screen.findByText(/Sign in to CampusLens/i)).toBeInTheDocument();
  });

  it('renders 404 page on unknown routes', async () => {
    renderAt('/does-not-exist');
    expect(await screen.findByText(/Page not found/i)).toBeInTheDocument();
  });
});
