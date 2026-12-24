import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { DragEndEvent } from '@dnd-kit/core';

const dnd = vi.hoisted(() => ({ end: (_: unknown): void => {} }));
vi.mock('@dnd-kit/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@dnd-kit/core')>()),
  DndContext: ({ children, onDragEnd }: { children: React.ReactNode; onDragEnd: (e: DragEndEvent) => void }) => {
    dnd.end = onDragEnd as (e: unknown) => void;
    return children;
  },
}));
const reorderNotes = vi.hoisted(() => vi.fn());
vi.mock('../../src/lib/noteMutations', () => ({ reorderNotes }));

import NoteList from '../../src/components/trip-notes/NoteList';
import { NOTE_SECTIONS, type NoteRow } from '../../src/lib/noteForms';

const flights = NOTE_SECTIONS.find((s) => s.key === 'flights')!;
const row = (id: number): NoteRow => ({ id, version: 1, flightNo: `NH${id}` });
const onReordered = vi.fn();
let replace: (rows: NoteRow[]) => void;

function Harness() {
  const [items, setItems] = useState([row(1), row(2), row(3)]);
  replace = setItems;
  return <NoteList tripId="t1" spec={flights} items={items} readOnly={false} onChange={setItems} onReordered={onReordered} onOpen={() => {}} onAdd={() => {}} />;
}
const shown = () => screen.getAllByTestId(/^note-row-/).map((el) => el.dataset.testid!.slice(9));
const drag = (from: number, to: number) => act(async () => { dnd.end({ active: { id: from }, over: { id: to } }); });

beforeEach(() => {
  reorderNotes.mockReset();
  onReordered.mockReset();
});

describe('拖移排序存不了', () => {
  it('還原順序並把說明留在清單上方，按重試送出同一個順序', async () => {
    reorderNotes.mockRejectedValueOnce(new Error('網路斷線'));
    render(<Harness />);
    await drag(3, 1);
    expect(screen.getByRole('alert')).toHaveTextContent('順序沒有存到，已還原。網路斷線');
    expect(shown()).toEqual(['1', '2', '3']);
    reorderNotes.mockResolvedValueOnce(undefined);
    fireEvent.click(screen.getByRole('button', { name: '重試' }));
    await waitFor(() => expect(onReordered).toHaveBeenCalledTimes(1));
    expect(reorderNotes).toHaveBeenLastCalledWith('t1', 'flights', [3, 1, 2]);
    expect(shown()).toEqual(['3', '1', '2']);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('重試前清單增減過：以現有的項目排序，新的放最後', async () => {
    reorderNotes.mockRejectedValueOnce(new Error('網路斷線')).mockResolvedValueOnce(undefined);
    render(<Harness />);
    await drag(3, 1);
    act(() => replace([row(1), row(3), row(4)]));
    fireEvent.click(screen.getByRole('button', { name: '重試' }));
    await waitFor(() => expect(reorderNotes).toHaveBeenLastCalledWith('t1', 'flights', [3, 1, 4]));
  });
});
