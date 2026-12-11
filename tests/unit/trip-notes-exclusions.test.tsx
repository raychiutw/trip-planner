import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import NoteAiExclusionsDialog from '../../src/components/trip-notes/NoteAiExclusionsDialog';
import TripNotesPage from '../../src/pages/TripNotesPage';
import { resetToasts } from '../../src/lib/toastBus';

const apiFetchMock = vi.fn();
vi.mock('../../src/lib/apiClient', () => ({
  apiFetch: (path: string, init?: RequestInit) => apiFetchMock(path, init),
}));
vi.mock('../../src/hooks/useRequireAuth', () => ({
  useRequireAuth: () => ({ ready: true }),
}));
vi.mock('../../src/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ email: 'owner@test' }),
}));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({ default: () => null }));

const NOTES = {
  flights: [],
  lodgings: [{
    id: 1,
    sortOrder: 0,
    name: 'Naha Hotel',
    address: '',
    checkInAt: '',
    checkOutAt: '',
    bookingNo: '',
    phone: '',
    note: '',
    version: 0,
  }],
  reservations: [],
  pretripNotes: [],
  emergencyContacts: [],
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/trip/trip-1/notes']}>
      <Routes>
        <Route path="/trip/:tripId/notes" element={<TripNotesPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  apiFetchMock.mockReset();
  resetToasts();
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn().mockImplementation(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
  window.scrollTo = vi.fn();
});

describe('TripNotesPage 切換行程', () => {
  it('切換行程後舊筆記晚回覆不會蓋掉目前行程的內容', async () => {
    const oldNotes = deferred<typeof NOTES>();
    apiFetchMock.mockImplementation((path: string) => {
      if (path === '/trips/trip-a/notes') return oldNotes.promise;
      if (path === '/trips/trip-b/notes') return Promise.resolve({ ...NOTES, lodgings: [{ ...NOTES.lodgings[0], name: 'Current Hotel' }] });
      return Promise.reject(new Error(`unexpected ${path}`));
    });
    function Harness() {
      const navigate = useNavigate();
      return <><button type="button" onClick={() => navigate('/trip/trip-b/notes')}>切換行程</button>
        <Routes><Route path="/trip/:tripId/notes" element={<TripNotesPage />} /></Routes></>;
    }
    render(<MemoryRouter initialEntries={['/trip/trip-a/notes']}><Harness /></MemoryRouter>);
    await waitFor(() => expect(apiFetchMock).toHaveBeenCalledWith('/trips/trip-a/notes', undefined));
    fireEvent.click(screen.getByRole('button', { name: '切換行程' }));
    expect(await screen.findByText('Current Hotel')).toBeInTheDocument();
    await act(async () => { oldNotes.resolve(NOTES); });
    expect(screen.getByText('Current Hotel')).toBeInTheDocument();
    expect(screen.queryByText('Naha Hotel')).not.toBeInTheDocument();
  });
});

describe('NoteAiExclusionsDialog', () => {
  it('可鍵盤關閉、列出刪除時間並單筆恢復；關閉後焦點回入口', async () => {
    apiFetchMock.mockImplementation((path: string, init?: RequestInit) => {
      if (init?.method === 'DELETE') return Promise.resolve({ ok: true });
      if (path.endsWith('/tips/exclusions')) {
        return Promise.resolve({
          items: [{
            id: 7,
            docType: 'tips',
            semanticKey: 'tips:currency',
            label: '貨幣',
            deletedAt: '2026-07-28 03:00:00',
          }],
        });
      }
      if (path.endsWith('/lodging-tips/exclusions')) return Promise.resolve({ items: [] });
      return Promise.reject(new Error(`unexpected ${path}`));
    });
    const onClose = vi.fn();
    const onRestored = vi.fn();
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>已排除 1 項</button>
          <NoteAiExclusionsDialog
            open={open}
            tripId="trip-1"
            docTypes={['tips', 'lodging-tips']}
            title="已排除的行前須知"
            onClose={() => {
              onClose();
              setOpen(false);
            }}
            onRestored={onRestored}
          />
        </>
      );
    }
    render(<Harness />);
    const trigger = screen.getByRole('button', { name: '已排除 1 項' });
    trigger.focus();
    fireEvent.click(trigger);

    expect(await screen.findByRole('dialog', { name: '已排除的行前須知' })).toBeInTheDocument();
    expect(await screen.findByText('貨幣')).toBeInTheDocument();
    expect(screen.getByText(/2026/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '恢復「貨幣」' }));
    await waitFor(() => expect(onRestored).toHaveBeenCalled());
    expect(screen.queryByText('貨幣')).not.toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});
