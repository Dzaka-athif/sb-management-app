import { LAYOUT, layoutCalendar, type MonthCalendar } from "@/lib/asisten/calendar";
import { CalendarDrawing } from "@/lib/asisten/calendar-drawing";

/** The assistant's calendar picture, drawn in the page at any width (the real site sends it as a PNG). */
export function CalendarPicture({ cal }: { cal: MonthCalendar }) {
  const { height, title, year } = layoutCalendar(cal);
  return (
    <svg viewBox={`0 0 ${LAYOUT.width} ${height}`} className="block h-auto w-full bg-white" role="img" aria-label={`${title} ${year}, ${cal.acara.length} acara`}>
      <foreignObject width={LAYOUT.width} height={height}>
        <CalendarDrawing cal={cal} />
      </foreignObject>
    </svg>
  );
}
