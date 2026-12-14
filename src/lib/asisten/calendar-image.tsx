import { ImageResponse } from "next/og";
import { LAYOUT, layoutCalendar, type MonthCalendar } from "./calendar";
import { CalendarDrawing } from "./calendar-drawing";

/** Draw a month calendar as a PNG. Uses next/og's bundled font, so nothing is fetched. */
export async function renderCalendarPng(cal: MonthCalendar): Promise<Uint8Array> {
  const image = new ImageResponse(CalendarDrawing({ cal }), { width: LAYOUT.width, height: layoutCalendar(cal).height });
  return new Uint8Array(await image.arrayBuffer());
}
