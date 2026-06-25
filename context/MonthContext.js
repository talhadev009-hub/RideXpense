import React, { createContext, useState } from 'react';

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

  return (
    <MonthContext.Provider value={{ selectedMonth, selectedYear, setMonth, setYear }}>
      {children}
    </MonthContext.Provider>
  );
}
