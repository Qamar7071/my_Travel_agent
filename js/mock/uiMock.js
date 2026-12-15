/* =========================================================
   UI MOCK DATA: the ONLY place for placeholder UI data.
   ---------------------------------------------------------
   Nothing in this file is AI output. It is sample data for
   UI elements that have no backend source yet. The UI marks
   it as "Sample data · not live" while `isMock` is true.
   ========================================================= */

const UI_MOCK = {
  isMock: true,

  // TODO: connect to backend: live road status and weather feed
  // (e.g. GET /api/conditions). When real data arrives, set
  // `updatedAt` to an ISO timestamp; the hero then shows
  // "Live roads & weather · updated X min ago" instead of the sample tag.
  liveConditions: {
    updatedAt: null,
    tiles: [
      { id: "kkh", label: "KKH", status: "open", headline: "Open both ways", detail: "Expect slow traffic near Dasu" },
      { id: "s1", label: "Skardu Road S-1", status: "slow", headline: "Single-lane sections", detail: "1–2 h delays possible near Shengus" },
      { id: "babusar", label: "Babusar Top", status: "closed", headline: "Closed for winter", detail: "Usually reopens in late May or June" },
      { id: "skardu-weather", label: "Skardu weather", status: "freezing", headline: "Below freezing at night", detail: "Pack thermals; roads icy after dark" }
    ]
  },

  // TODO: connect to backend: road status per destination (keys are TTA_DATA destination ids)
  destinationRoads: {
    skardu: "slow",
    hunza: "open",
    swat: "open",
    murree: "open",
    naran: "closed",
    fairy: "closed",
    neelum: "slow"
  },

  // TODO: connect to backend: user's home region from their profile. Used only when profile.city is empty.
  profileLocation: "Skardu, Gilgit-Baltistan"
};

/* Async accessors, so swapping in fetch() later doesn't change the UI code. */
const UiData = {
  // TODO: connect to backend: replace with Backend.api("GET", "/api/conditions")
  liveConditions() {
    return Promise.resolve(UI_MOCK.liveConditions);
  },
  // TODO: connect to backend
  roadStatus(destId) {
    return UI_MOCK.destinationRoads[destId] || null;
  }
};
