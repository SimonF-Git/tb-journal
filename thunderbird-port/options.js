const SETTING_KEY =
  "calendarPropertiesDisplayEnabled";

const checkbox =
  document.getElementById("calendar-properties-display");

const status =
  document.getElementById("save-status");

const t = (key, substitutions) =>
  browser.i18n.getMessage(key, substitutions) || key;

async function loadSetting() {
  const settings =
    await browser.storage.local.get(SETTING_KEY);

  checkbox.checked =
    settings[SETTING_KEY] !== false;
}

checkbox.addEventListener("change", async () => {
  const previousValue =
    !checkbox.checked;

  checkbox.disabled = true;
  status.textContent = "";

  try {
    await browser.storage.local.set({
      [SETTING_KEY]: checkbox.checked
    });

    status.textContent =
      t("optionsSaved");
  } catch (error) {
    checkbox.checked = previousValue;
    status.textContent =
      t("optionsSaveError");
    console.error(`[TB-JOURNAL] ${t("optionsSaveConsoleError")}`, error);
  } finally {
    checkbox.disabled = false;
  }
});

loadSetting().catch(error => {
  checkbox.disabled = true;
  status.textContent =
    t("optionsLoadError");
  console.error(`[TB-JOURNAL] ${t("optionsLoadConsoleError")}`, error);
});
