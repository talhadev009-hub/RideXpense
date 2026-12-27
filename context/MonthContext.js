import React, { createContext, useMemo, useState } from 'react';

const now = new Date();

export const MonthContext = createContext({
  selectedMonth: now.getMonth(),
  selectedYear: now.getFullYear(),
  setMonth: () => {},
  setYear: () => {},
});

export function MonthProvider({ children }) {
  const [selectedMonth, setMonth] = useState(now.getMonth());
  const [selectedYear, setYear] = useState(now.getFullYear());

  const value = useMemo(
    () => ({ selectedMonth, selectedYear, setMonth, setYear }),
    [selectedMonth, selectedYear],
  );

  return (
    <MonthContext.Provider value={value}>
      {children}
    </MonthContext.Provider>
  );
}
