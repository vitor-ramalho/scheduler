import { Suspense } from "react";
import CalendarPage from "./components/CalendarPage";

const Calendar = () => (
  <Suspense>
    <CalendarPage />
  </Suspense>
);

export default Calendar;
