"use client";

import { useState } from "react";
import {
  DatePicker,
  DatePickerTrigger,
  DatePickerContent,
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
} from "@/components/ui/date-picker";
import { CalendarDots, CaretLeft, CaretRight } from "@/components/icons";
import { inputClassName } from "@/components/ui/input";
import { localDate } from "@/lib/format";

function shiftDays(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return localDate(date);
}

function dateText(value: string) {
  const today = localDate();
  if (value === today) return "Hoje";
  if (value === shiftDays(-1)) return "Ontem";
  if (value === shiftDays(1)) return "Amanhã";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
    .format(new Date(value + "T12:00:00"))
    .replace(/ de /g, " ")
    .replace(".", "");
}

/** Campo de data com o calendário do app (no lugar do calendário do navegador). */
export function DateField({
  id,
  name,
  defaultValue,
  disabled = false,
}: {
  id: string;
  name: string;
  defaultValue?: string;
  disabled?: boolean;
}) {
  const [value, setValue] = useState(defaultValue || localDate());
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(value.slice(0, 7));
  function apply(next: string) {
    setValue(next);
    setView(next.slice(0, 7));
    setOpen(false);
  }
  const presets: [string, string][] = [
    ["Hoje", shiftDays(0)],
    ["Ontem", shiftDays(-1)],
    ["Amanhã", shiftDays(1)],
  ];
  return (
    <>
      <DatePicker
        locale="pt-BR"
        weekStartsOn={0}
        value={value}
        month={view}
        onMonthChange={setView}
        onValueChange={(next) => {
          if (typeof next === "string" && next) apply(next);
        }}
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) setView(value.slice(0, 7));
        }}
        disabled={disabled}
        name={disabled ? undefined : name}
        required
        showOutsideDays={false}
      >
        <DatePickerTrigger
          id={id}
          className={`${inputClassName} goal-deadline-trigger date-field-trigger`}
          aria-label={`Escolher data: ${dateText(value)}`}
        >
          <CalendarDots size={15} aria-hidden="true" />
          <span>{dateText(value)}</span>
        </DatePickerTrigger>
        <DatePickerContent
          align="end"
          sideOffset={8}
          className="period-picker-panel t-dropdown goal-deadline-panel date-field-panel"
        >
          <div className="period-picker-presets">
            {presets.map(([label, date]) => (
              <button
                key={label}
                type="button"
                className="period-preset"
                data-active={value === date || undefined}
                onClick={() => apply(date)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="period-picker-divider" aria-hidden="true" />
          <div className="period-picker-calendar">
            <div className="period-picker-year">
              <CalendarPrevious className="icon-button" aria-label="Mês anterior">
                <CaretLeft size={15} />
              </CalendarPrevious>
              <CalendarHeading render={<strong />} />
              <CalendarNext className="icon-button" aria-label="Próximo mês">
                <CaretRight size={15} />
              </CalendarNext>
            </div>
            <CalendarGrid className="sdk-calendar-grid" aria-label="Dia">
              <CalendarWeekdays className="sdk-calendar-weekdays">
                {(index) => <CalendarWeekday index={index} />}
              </CalendarWeekdays>
              <CalendarWeeks>
                {(cell) => (
                  <CalendarDay value={cell.date} className="period-month" />
                )}
              </CalendarWeeks>
            </CalendarGrid>
          </div>
        </DatePickerContent>
      </DatePicker>
      {disabled ? <input type="hidden" name={name} value={value} /> : null}
    </>
  );
}
