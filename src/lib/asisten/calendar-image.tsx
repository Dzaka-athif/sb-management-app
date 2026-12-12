import { ImageResponse } from "next/og";
import { colWidth, LAYOUT, layoutCalendar, type MonthCalendar, WEEKDAYS_EN } from "./calendar";

/**
 * Draw a month calendar as a PNG, in the style of the pengurus calendar:
 * year small above a large title, weekday names, then per week a strip of
 * date numbers (coloured on days with an event) above the events.
 * Uses next/og's bundled font, so nothing is fetched.
 */

const INK = "#1a1a1a";
const RULE = "#3a3a3a";
const LIGHT_RULE = "#8a8a8a";

export async function renderCalendarPng(cal: MonthCalendar): Promise<Uint8Array> {
  const { title, year, weeks, height } = layoutCalendar(cal);
  const L = LAYOUT;
  const cell = (i: number) => ({ width: colWidth, borderLeft: i === 0 ? "none" : `1.5px solid ${RULE}` });

  const image = new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: "#ffffff", color: INK, padding: L.margin, fontSize: L.eventSize }}>
        <div style={{ display: "flex", fontSize: L.yearSize, lineHeight: 1, marginBottom: 8 }}>{year}</div>
        <div style={{ display: "flex", fontSize: L.titleSize, lineHeight: 1, letterSpacing: 1, marginBottom: 12 }}>{title}</div>

        <div style={{ display: "flex", height: L.headerHeight, alignItems: "center", borderBottom: `1.5px solid ${RULE}` }}>
          {WEEKDAYS_EN.map((d) => (
            <div key={d} style={{ display: "flex", width: colWidth, justifyContent: "center", fontSize: L.weekdaySize, letterSpacing: 1.5 }}>
              {d}
            </div>
          ))}
        </div>

        {weeks.map((week, w) => (
          <div key={w} style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", height: L.dateHeight, borderBottom: `1.5px solid ${RULE}` }}>
              {week.days.map((d, i) => (
                <div
                  key={i}
                  style={{
                    ...cell(i),
                    display: "flex",
                    justifyContent: "flex-end",
                    alignItems: "center",
                    paddingRight: 12,
                    fontSize: L.dateSize,
                    background: d.color ?? "#ffffff",
                  }}
                >
                  {d.day ?? ""}
                </div>
              ))}
            </div>
            <div style={{ display: "flex", height: week.eventsHeight, borderBottom: `1.5px solid ${RULE}` }}>
              {week.days.map((d, i) => (
                <div key={i} style={{ ...cell(i), display: "flex", flexDirection: "column" }}>
                  {d.events.map((e, k) => (
                    <div
                      key={k}
                      style={{
                        display: "flex",
                        justifyContent: "center",
                        textAlign: "center",
                        minHeight: e.height,
                        flexShrink: 0,
                        padding: `${L.eventPadY}px 10px`,
                        lineHeight: `${L.lineHeight}px`,
                        borderTop: k === 0 ? "none" : `1px solid ${LIGHT_RULE}`,
                      }}
                    >
                      {e.text}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    ),
    { width: L.width, height },
  );
  return new Uint8Array(await image.arrayBuffer());
}
