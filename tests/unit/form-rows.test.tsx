import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { FormCheckRow, FormDateRow, FormGroup, FormRow, FormStepperRow, FormSwitchRow, FormTimeRow } from '../../src/components/form/FormRows';

function Dates() {
  const [start, setStart] = useState('2026-07-01');
  const [end, setEnd] = useState('');
  const [time, setTime] = useState('09:30');
  return (
    <FormGroup title="日期" note="共 5 天">
      <FormDateRow label="開始" value={start} onChange={setStart} testId="start" />
      <FormDateRow label="結束" value={end} min={start} onChange={setEnd} testId="end" />
      <FormTimeRow label="抵達" value={time} onChange={setTime} testId="time" />
    </FormGroup>
  );
}

describe('日期與時間在欄位下方展開', () => {
  it('點日期才在那一列下方展開月曆，不開另一層視窗；選好就收起並更新', () => {
    render(<Dates />);
    const row = screen.getByTestId('start');
    expect(row.querySelector('.tp-calendar')).toBeNull();
    const trigger = within(row).getByRole('button');
    expect(trigger).toHaveTextContent('7 月 1 日（三）');
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(row.querySelector('.tp-calendar')).not.toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(within(row).getByRole('button', { name: '2026 年 7 月 3 日 星期五' }));
    expect(trigger).toHaveTextContent('7 月 3 日（五）');
    expect(row.querySelector('.tp-calendar')).toBeNull();
  });

  it('同一組同時只展開一個', () => {
    render(<Dates />);
    fireEvent.click(within(screen.getByTestId('start')).getByRole('button'));
    fireEvent.click(within(screen.getByTestId('end')).getByRole('button'));
    expect(document.querySelectorAll('.tp-calendar')).toHaveLength(1);
    expect(screen.getByTestId('end').querySelector('.tp-calendar')).not.toBeNull();
  });

  it('還沒選時顯示「選擇」，讀得出是哪個欄位；早於最小日期的不能選', () => {
    render(<Dates />);
    const trigger = within(screen.getByTestId('end')).getByRole('button', { name: '選擇，結束' });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('button', { name: '上個月' }).closest('button')!);
    expect(within(screen.getByTestId('end')).getByRole('button', { name: /^2026 年 7 月 1 日 星期三/ })).toBeEnabled();
  });

  it('Esc 只收起月曆，不傳到外層', () => {
    render(<Dates />);
    const row = screen.getByTestId('start');
    fireEvent.click(within(row).getByRole('button'));
    const notPrevented = fireEvent.keyDown(within(row).getByRole('button', { name: '下個月' }), { key: 'Escape' });
    expect(notPrevented).toBe(false);
    expect(row.querySelector('.tp-calendar')).toBeNull();
    expect(document.activeElement).toBe(within(row).getByRole('button'));
  });

  it('時間在下方展開時與分，選了時還能接著選分', () => {
    render(<Dates />);
    const row = screen.getByTestId('time');
    const trigger = within(row).getByRole('button');
    fireEvent.click(trigger);
    fireEvent.click(within(row).getByRole('button', { name: '14' }));
    expect(trigger).toHaveTextContent('14:30');
    fireEvent.click(within(within(row).getByLabelText('分鐘')).getByRole('button', { name: '45' }));
    expect(trigger).toHaveTextContent('14:45');
  });
});

describe('列', () => {
  it('分組有小標與註腳', () => {
    render(<Dates />);
    expect(screen.getByRole('group', { name: '日期' })).toHaveAccessibleDescription('共 5 天');
  });

  it('可以點的列把值一起讀出來', () => {
    const onPress = vi.fn();
    render(<FormGroup><FormRow label="目的地" value="沖繩" onPress={onPress} /></FormGroup>);
    fireEvent.click(screen.getByRole('button', { name: '目的地 沖繩' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('加減到上下限就停用', () => {
    render(<FormStepperRow label="天數" value={1} min={1} max={30} unit="天" onChange={vi.fn()} testId="days" />);
    expect(screen.getByRole('button', { name: '天數 減 1 天' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '天數 加 1 天' })).toBeEnabled();
  });

  it('切換與勾選用原生的角色', () => {
    const toggle = vi.fn();
    const check = vi.fn();
    render(<><FormSwitchRow label="公開行程" checked={false} onChange={toggle} /><FormCheckRow label="日圓 JPY" checked onChange={check} /></>);
    fireEvent.click(screen.getByRole('switch', { name: '公開行程' }));
    expect(toggle).toHaveBeenCalledWith(true);
    expect(screen.getByRole('checkbox', { name: '日圓 JPY' })).toBeChecked();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(check).toHaveBeenCalledWith(false);
  });
});
