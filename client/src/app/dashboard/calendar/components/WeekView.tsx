import { addDays, startOfWeek } from "@/utils/dateUtils";
import Timeline from "./Timeline";
import type { GridProps } from "./CalendarPage";

const WeekView = ({ currentDate, ...rest }: GridProps) => {
  const monday = startOfWeek(currentDate);
  return <Timeline days={Array.from({ length: 7 }, (_, i) => addDays(monday, i))} minWidth={760} {...rest} />;
};

export default WeekView;
