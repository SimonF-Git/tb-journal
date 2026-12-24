var { ExtensionCommon } =
  ChromeUtils.importESModule(
    "resource://gre/modules/ExtensionCommon.sys.mjs"
  );

var { cal } =
  ChromeUtils.importESModule(
    "resource:///modules/calendar/calUtils.sys.mjs"
  );

var { ExtensionSupport } =
  ChromeUtils.importESModule(
    "resource:///modules/ExtensionSupport.sys.mjs"
  );

const CALENDAR_PROPERTIES_URL =
  "chrome://calendar/content/calendar-properties-dialog.xhtml";

const XHTML_NAMESPACE =
  "http://www.w3.org/1999/xhtml";

const calendarPropertiesListeners =
  new Map();


function dateToString(date) {

  if (!date) {
    return null;
  }

  try {
    return date.icalString;
  } catch (error) {
    return null;
  }
}

function getCalDavProvider(calendar) {
  const wrappedCalendar =
    calendar.wrappedJSObject || calendar;

  const uncachedCalendar =
    wrappedCalendar.mUncachedCalendar || wrappedCalendar;

  return uncachedCalendar.wrappedJSObject || uncachedCalendar;
}

async function getAdvertisedComponents(calendar, localize) {
  if (calendar.type !== "caldav") {
    return null;
  }

  const provider =
    getCalDavProvider(calendar);

  if (!provider.session || typeof provider.makeUri !== "function") {
    throw new Error(localize("errorCalDavProviderUnavailable"));
  }

  const { CalDavPropfindRequest } =
    ChromeUtils.importESModule(
      "resource:///modules/caldav/CalDavRequest.sys.mjs"
    );

  const request =
    new CalDavPropfindRequest(
      provider.session,
      provider,
      provider.makeUri(),
      ["C:supported-calendar-component-set"]
    );

  const response =
    await request.commit();

  if (!response.ok) {
    throw new Error(
      localize("errorCalDavComponentsRequest", [String(response.status)])
    );
  }

  const components =
    response.firstProps?.["C:supported-calendar-component-set"];

  return components ? [...components] : [];
}

function appendSupportedComponentsRow(window, localize) {
  const document =
    window.document;

  const table =
    document.getElementById("calendar-properties-table");

  if (!table || document.getElementById("tb-journal-supported-components-row")) {
    return null;
  }

  const row =
    document.createElementNS(XHTML_NAMESPACE, "tr");

  row.id =
    "tb-journal-supported-components-row";

  const heading =
    document.createElementNS(XHTML_NAMESPACE, "th");

  const label =
    document.createXULElement("label");

  label.setAttribute(
    "value",
    localize("calendarSupportedComponentsLabel")
  );

  heading.appendChild(label);

  const valueCell =
    document.createElementNS(XHTML_NAMESPACE, "td");

  const value =
    document.createElementNS(XHTML_NAMESPACE, "span");

  value.id =
    "tb-journal-supported-components";

  value.textContent =
    localize("calendarSupportedComponentsLoading");

  valueCell.appendChild(value);
  row.append(heading, valueCell);

  const insertBefore =
    document.getElementById("calendar-color-row");

  table.insertBefore(row, insertBefore);

  return value;
}

function removeSupportedComponentsRow(window) {
  window.document
    .getElementById("tb-journal-supported-components-row")
    ?.remove();
}

function formatComponent(component, localize) {
  const labels = {
    VEVENT: "calendarComponentEvents",
    VTODO: "calendarComponentTasks",
    VJOURNAL: "calendarComponentJournals"
  };

  return labels[component]
    ? localize(labels[component])
    : component;
}

async function populateSupportedComponents(window, localize) {
  const calendar =
    window.arguments?.[0]?.calendar;

  if (!calendar) {
    throw new Error(localize("errorCalendarDialogNoCalendar"));
  }

  const value =
    appendSupportedComponentsRow(window, localize);

  if (!value) {
    return;
  }

  try {
    const components =
      await getAdvertisedComponents(calendar, localize);

    if (!value.isConnected) {
      return;
    }

    if (components === null) {
      value.textContent =
        localize("calendarSupportedComponentsUnavailable");
    } else if (components.length === 0) {
      value.textContent =
        localize("calendarSupportedComponentsNotAdvertised");
    } else {
      value.textContent =
        components
          .map(component => formatComponent(component, localize))
          .join(", ");
    }
  } catch (error) {
    console.error(
      `[TB-JOURNAL] ${localize("calendarComponentsReadConsoleError")}`,
      error
    );

    if (value.isConnected) {
      value.textContent =
        localize("calendarSupportedComponentsError");
    }
  }
}


function journalToPlainObject(item, calendar) {

  return {
    id:
      String(item.id || ""),

    calendarId:
      String(calendar.id),

    uid:
      String(item.id || ""),

    summary:
      String(item.title || ""),

    description:
      String(
        item.getProperty("DESCRIPTION") || ""
      ),

    dtstart:
      dateToString(
        item.startDate
      ),

    dtstamp:
      dateToString(
        item.getProperty("DTSTAMP")
      ),

    icalString:
      String(item.icalString || "")
  };
}


var tbJournalCalendar =
  class extends ExtensionCommon.ExtensionAPI {

    getAPI(context) {

      const t = (key, substitutions = []) => {
        const msg =
          context.extension?.localizeMessage?.(key, substitutions) ??
          context.extension?.localeData?.localizeMessage?.(key, substitutions);
        return msg || key;
      };

      const windowListenerId =
        `${context.extension.id}-calendar-properties-${Date.now()}-${Math.random()
          .toString(16)
          .slice(2)}`;

      const setCalendarPropertiesDisplayEnabled =
        enabled => {
          if (enabled && !calendarPropertiesListeners.has(windowListenerId)) {
            ExtensionSupport.registerWindowListener(
              windowListenerId,
              {
                chromeURLs: [CALENDAR_PROPERTIES_URL],

                onLoadWindow(window) {
                  populateSupportedComponents(window, t).catch(error => {
                    console.error(
                      `[TB-JOURNAL] ${t("calendarPropertiesDisplayInitializeConsoleError")}`,
                      error
                    );
                  });
                }
              }
            );
            calendarPropertiesListeners.set(windowListenerId, true);
          } else if (!enabled && calendarPropertiesListeners.has(windowListenerId)) {
            ExtensionSupport.unregisterWindowListener(windowListenerId);
            calendarPropertiesListeners.delete(windowListenerId);
            for (const window of ExtensionSupport.openWindows) {
              if (window.document.location.href === CALENDAR_PROPERTIES_URL) {
                removeSupportedComponentsRow(window);
              }
            }
          }
        };

      context.callOnClose({
        close() {
          setCalendarPropertiesDisplayEnabled(false);
        }
      });

      console.log(
        t("logExperimentGetApi")
      );

      return {

        tbJournalCalendar: {

          async setCalendarPropertiesDisplayEnabled(enabled) {
            setCalendarPropertiesDisplayEnabled(enabled);
          },

          async ping() {

            console.log(
              t("logExperimentPing")
            );

            return "PONG";
          },


          async listCalendars() {

            console.log(
              t("logExperimentListCalendars")
            );

            const calendars =
              cal.manager.getCalendars();

            console.log(
              t("logCalendarsCount", [String(calendars.length)])
            );

            return calendars.map(
              calendar => ({

                id:
                  String(calendar.id),

                name:
                  String(calendar.name || ""),

                type:
                  String(calendar.type || ""),

                uri:
                  String(calendar.uri?.spec || ""),

                readOnly:
                  Boolean(calendar.readOnly)

              })
            );
          },


          async createJournal(calendarId) {

            console.log(
              t("logExperimentCreateJournal"),
              calendarId
            );

            const calendar =
              cal.manager
                .getCalendars()
                .find(
                  calendar =>
                    String(calendar.id) ===
                    String(calendarId)
                );

            if (!calendar) {
              throw new Error(
                t("errorCalendarNotFound", [String(calendarId)])
              );
            }

            const uid =
              ("tb-journal-" + Date.now() + "-" + Math.random().toString(16).slice(2));

            const now =
              new Date()
                .toISOString()
                .replace(/\.\d{3}Z$/, "Z")
                .replace(/[-:]/g, "");

            const icalString =
`BEGIN:VCALENDAR\r
VERSION:2.0\r
PRODID:-//TB Journal//EN\r
BEGIN:VJOURNAL\r
UID:${uid}\r
DTSTAMP:${now}\r
SUMMARY:${t("experimentTestJournalSummary")}\r
DESCRIPTION:${t("experimentTestJournalDescription")}\r
END:VJOURNAL\r
END:VCALENDAR\r
`;

            console.log(
              t("logVjournalCreated"),
              icalString
            );

            console.log(
              t("logCalendarLabel"),
              {
                id: String(calendar.id),
                name: String(calendar.name || ""),
                type: String(calendar.type || ""),
                uri: String(calendar.uri?.spec || "")
              }
            );

            return {
              id: uid,
              icalString
            };
          },

          async listJournals(calendarId) {

            console.log(
              t("logExperimentListJournals"),
              calendarId
            );

            const calendar =
              cal.manager
                .getCalendars()
                .find(
                  calendar =>
                    String(calendar.id) ===
                    String(calendarId)
                );

            if (!calendar) {

              throw new Error(
                t("errorCalendarNotFound", [String(calendarId)])
              );
            }


            const items =
              await calendar.getItemsAsArray(
                Ci.calICalendar.ITEM_FILTER_ALL_ITEMS,
                0,
                null,
                null
              );


            console.log(
              t("logThunderbirdReturnedItems", [String(items.length)])
            );

            /*
             * Diagnostics: What data does Thunderbird actually
             * return for the calendar items?
             */
            for (const [index, item] of items.slice(0, 10).entries()) {

              const ical =
                item.icalString || "";

              console.log(
                "[TB-JOURNAL] ITEM",
                index,
                {
                  id: item.id,
                  title: item.title,
                  summary: item.getProperty
                    ? item.getProperty("SUMMARY")
                    : null,

                  type: item.type,
                  itemType: item.itemType,

                  hasIcalString:
                    typeof item.icalString === "string",

                  icalLength:
                    ical.length,

                  icalStart:
                    ical.substring(0, 200)
                }
              );
            }

            for (const [index, item] of items.slice(0, 10).entries()) {

              let componentType = t("logNotAvailable");
              let icalString = t("logNotAvailable");

              try {
                if (item.icalComponent) {
                  componentType =
                    item.icalComponent.componentType ||
                    t("logNoComponentType");

                  icalString =
                    item.icalComponent.icalString ||
                    t("logNoIcalString");
                }
              } catch (e) {
                componentType = t("errorGeneric", [e.message]);
              }

              console.log(
                "[TB-JOURNAL] COMPONENT",
                index,
                {
                  componentType,
                  icalString: String(icalString).slice(0, 500)
                }
              );
            }

            const journals =
              items.filter(item => {

                try {
                  return (
                    item.icalComponent &&
                    item.icalComponent.componentType === "VJOURNAL"
                  );
                } catch (e) {
                  console.error(
                    t("logVjournalCheckError"),
                    e
                  );

                  return false;
                }
              });

            console.log(
              t("logVjournalCount"),
              journals.length
            );


            for (const journal of journals) {

              console.log(
                t("logVjournalEntry"),
                journal.title
              );

              console.log(
                journal.icalString
              );
            }


            return journals.map(
              journal =>
                journalToPlainObject(
                  journal,
                  calendar
                )
            );
          }

        }

      };
    }
  };

this.tbJournalCalendar =
  tbJournalCalendar;
