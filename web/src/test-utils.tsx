import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { App } from './App.tsx';
import { createQueryClient } from './query-client.ts';

type Answer = (request: Request) => Response | Promise<Response>;

/**
 * Stands in for the API. Answers "GET /courts" and the like, and returns the
 * list of requests it got. Remember vi.unstubAllGlobals() after the test.
 */
export function fakeApi(answers: Record<string, Answer>): Request[] {
  const requests: Request[] = [];
  vi.stubGlobal(
    'fetch',
    async (input: string | Request, init?: RequestInit) => {
      const request =
        typeof input === 'string'
          ? new Request(new URL(input, 'http://localhost'), init)
          : input;
      requests.push(request.clone());
      const path = new URL(request.url).pathname.replace('/api/v1', '');
      const answer = answers[`${request.method} ${path}`];
      if (!answer) {
        throw new Error(`The test has no answer for ${request.method} ${path}`);
      }
      return answer(request);
    },
  );
  return requests;
}

/** The body of a failed request, the way the API writes it. */
export const refuse = (status: number, code: string) =>
  Response.json({ code, message: 'In English', details: [] }, { status });

/** Opens the app at an address. */
export function openApp(address: string) {
  let current = address;
  function Address() {
    const { pathname, search } = useLocation();
    current = pathname + search;
    return null;
  }
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={[address]}>
        <App />
        <Address />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { address: () => decodeURIComponent(current) };
}
