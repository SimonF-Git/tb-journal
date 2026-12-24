function t(key, fallback = key) {
  return browser.i18n.getMessage(key) || fallback;
}

console.log(
  t("backgroundStarted", "[TB-JOURNAL] started")
);

const CALENDAR_PROPERTIES_DISPLAY_SETTING =
  "calendarPropertiesDisplayEnabled";

async function setCalendarPropertiesDisplayEnabled(enabled) {
  await browser.tbJournalCalendar.setCalendarPropertiesDisplayEnabled(enabled);
}

async function loadCalendarPropertiesDisplaySetting() {
  const settings =
    await browser.storage.local.get(CALENDAR_PROPERTIES_DISPLAY_SETTING);

  await setCalendarPropertiesDisplayEnabled(
    settings[CALENDAR_PROPERTIES_DISPLAY_SETTING] !== false
  );
}

browser.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local" || !(CALENDAR_PROPERTIES_DISPLAY_SETTING in changes)) {
    return;
  }

  setCalendarPropertiesDisplayEnabled(
    changes[CALENDAR_PROPERTIES_DISPLAY_SETTING].newValue !== false
  ).catch(error => {
    console.error(
      `[TB-JOURNAL] ${t("backgroundApplyCalendarPropertiesError")}`,
      error
    );
  });
});

loadCalendarPropertiesDisplaySetting().catch(error => {
  console.error(
    `[TB-JOURNAL] ${t("backgroundInitializeCalendarPropertiesError")}`,
    error
  );
});


async function openJournal() {

  const url =
    browser.runtime.getURL(
      "journal.html"
    );


  const tabs =
    await browser.tabs.query({});


  const existing =
    tabs.find(
      tab => tab.url === url
    );


  if (existing) {

    await browser.tabs.update(
      existing.id,
      {
        active: true
      }
    );

    return;
  }


  await browser.tabs.create({
    url
  });
}


browser.browserAction.onClicked.addListener(
  openJournal
);


browser.commands.onCommand.addListener(
  command => {

    if (command === "open-journal") {
      openJournal();
    }

  }
);
