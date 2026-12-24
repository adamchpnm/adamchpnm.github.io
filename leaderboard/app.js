const STORAGE_KEY = "adamchpnm-football-leaderboard-v1";
const setupView = document.querySelector("#setup-view");
const tournamentView = document.querySelector("#tournament-view");
const teamCountInput = document.querySelector("#team-count");
const meetingsInput = document.querySelector("#meetings");
const teamFields = document.querySelector("#team-fields");
const saveStatus = document.querySelector("#save-status");
const fixtureList = document.querySelector("#fixture-list");
const resultsDialog = document.querySelector("#results-dialog");
let tournament = null;
let activeTab = "matches";
let matchFilter = "upcoming";

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function showStatus(message) {
  saveStatus.textContent = message;
}

function buildTeamFields(count) {
  const previous = Array.from(teamFields.querySelectorAll(".team-entry"), (entry) => ({
    name: entry.querySelector('[data-field="name"]').value,
    players: entry.querySelector('[data-field="players"]').value,
  }));
  teamFields.replaceChildren();

  for (let index = 0; index < count; index += 1) {
    const entry = document.createElement("fieldset");
    entry.className = "team-entry";
    const legend = makeElement("legend", "", `Team ${index + 1}`);
    const fields = makeElement("div", "team-entry-fields");
    const nameLabel = makeElement("label", "field", "Team name / captain");
    const nameInput = makeElement("input");
    nameInput.type = "text";
    nameInput.maxLength = 40;
    nameInput.autocomplete = "name";
    nameInput.placeholder = `Team ${index + 1}`;
    nameInput.dataset.field = "name";
    nameInput.value = previous[index]?.name || `Team ${index + 1}`;
    nameLabel.append(nameInput);

    const playersLabel = makeElement("label", "field players-field", "Players (optional)");
    const playersInput = makeElement("textarea");
    playersInput.maxLength = 1000;
    playersInput.placeholder = "One name per line, or separate names with commas";
    playersInput.dataset.field = "players";
    playersInput.value = previous[index]?.players || "";
    const hint = makeElement("span", "field-hint", "You can skip this and add no roster.");
    playersLabel.append(playersInput, hint);
    fields.append(nameLabel, playersLabel);
    entry.append(legend, fields);
    teamFields.append(entry);
  }
}

function parsePlayers(value) {
  return value.split(/[\n,]/).map((name) => name.trim()).filter(Boolean);
}

function makeFixtures(teams, meetings) {
  const participants = teams.map((team) => team.id);
  if (participants.length % 2 === 1) participants.push(null);
  const roundsPerCycle = participants.length - 1;
  const half = participants.length / 2;
  const matches = [];
  let rotation = participants.slice();

  for (let cycle = 0; cycle < meetings; cycle += 1) {
    for (let round = 0; round < roundsPerCycle; round += 1) {
      for (let pair = 0; pair < half; pair += 1) {
        const home = rotation[pair];
        const away = rotation[rotation.length - 1 - pair];
        if (home === null || away === null) continue;
        matches.push({
          id: `${cycle}-${round}-${pair}`,
          round: cycle * roundsPerCycle + round + 1,
          home,
          away,
          score: null,
        });
      }
      rotation = [rotation[0], rotation[rotation.length - 1], ...rotation.slice(1, -1)];
    }
    rotation = participants.slice();
  }
  return matches;
}

function persistTournament() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tournament));
    showStatus("Saved on this device");
  } catch (error) {
    showStatus("Could not save on this device. Keep this page open to retain your tournament.");
    console.error("Unable to save tournament to local storage", error);
  }
}

function standings() {
  const stats = new Map(tournament.teams.map((team) => [team.id, {
    team,
    played: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    points: 0,
  }]));

  for (const match of tournament.matches) {
    if (!match.score) continue;
    const [homeGoals, awayGoals] = match.score;
    const home = stats.get(match.home);
    const away = stats.get(match.away);
    home.played += 1;
    away.played += 1;
    home.goalsFor += homeGoals;
    home.goalsAgainst += awayGoals;
    away.goalsFor += awayGoals;
    away.goalsAgainst += homeGoals;
    if (homeGoals > awayGoals) {
      home.wins += 1;
      home.points += 3;
      away.losses += 1;
    } else if (homeGoals < awayGoals) {
      away.wins += 1;
      away.points += 3;
      home.losses += 1;
    } else {
      home.draws += 1;
      away.draws += 1;
      home.points += 1;
      away.points += 1;
    }
  }

  return Array.from(stats.values()).map((row) => ({
    ...row,
    goalDifference: row.goalsFor - row.goalsAgainst,
  })).sort((a, b) => b.points - a.points
    || b.goalDifference - a.goalDifference
    || b.goalsFor - a.goalsFor
    || b.wins - a.wins
    || a.team.name.localeCompare(b.team.name));
}

function appendTable(container, rows, championIds = new Set()) {
  const table = document.createElement("table");
  const thead = document.createElement("thead");
  const headerRow = document.createElement("tr");
  for (const heading of ["#", "Team", "P", "W", "D", "L", "GD", "Pts"]) {
    headerRow.append(makeElement("th", "", heading));
  }
  thead.append(headerRow);
  const tbody = document.createElement("tbody");
  rows.forEach((row, index) => {
    const tr = document.createElement("tr");
    const values = [String(index + 1), row.team.name, String(row.played), String(row.wins), String(row.draws), String(row.losses), String(row.goalDifference), String(row.points)];
    values.forEach((value, column) => {
      const cell = makeElement("td", column === 1 ? `leader-team${championIds.has(row.team.id) ? " is-champion" : ""}` : "", value);
      tr.append(cell);
    });
    tbody.append(tr);
  });
  table.append(thead, tbody);
  container.replaceChildren(table);
}

function getChampions(rows) {
  if (!rows.length) return [];
  const top = rows[0];
  return rows.filter((row) => row.points === top.points
    && row.goalDifference === top.goalDifference
    && row.goalsFor === top.goalsFor
    && row.wins === top.wins);
}

function renderResults() {
  const rows = standings();
  const champions = getChampions(rows);
  const winnerSummary = document.querySelector("#winner-summary");
  winnerSummary.replaceChildren();
  for (const champion of champions) {
    const winner = makeElement("div", "winner-team");
    winner.append(makeElement("h3", "", champions.length > 1 ? `Joint winner: ${champion.team.name}` : champion.team.name));
    const roster = champion.team.players.length
      ? `Players: ${champion.team.players.join(", ")}`
      : "No player names were added for this team.";
    winner.append(makeElement("p", "", roster));
    winnerSummary.append(winner);
  }
  appendTable(document.querySelector("#final-table"), rows, new Set(champions.map((row) => row.team.id)));
}

function renderFixtures() {
  const visibleMatches = tournament.matches.filter((match) => matchFilter === "played" ? Boolean(match.score) : !match.score);
  fixtureList.replaceChildren();
  if (visibleMatches.length === 0) {
    const message = matchFilter === "played" ? "No matches have been played yet." : "All matches have a score.";
    fixtureList.append(makeElement("div", "empty-state", message));
    return;
  }

  let currentRound = null;
  for (const match of visibleMatches) {
    if (match.round !== currentRound) {
      currentRound = match.round;
      fixtureList.append(makeElement("h3", "round-heading", `Round ${currentRound}`));
    }
    const home = tournament.teams.find((team) => team.id === match.home);
    const away = tournament.teams.find((team) => team.id === match.away);
    const card = makeElement("article", "fixture-card");
    const info = makeElement("div", "fixture-info");
    info.append(makeElement("p", "fixture-round", `Match ${tournament.matches.indexOf(match) + 1}`));
    const teamNames = makeElement("div", "fixture-teams");
    const homeName = makeElement("span", "fixture-team", home.name);
    const awayName = makeElement("span", "fixture-team", away.name);
    teamNames.append(homeName, makeElement("span", "fixture-vs", "vs"), awayName);
    if (match.score) {
      if (match.score[0] > match.score[1]) homeName.classList.add("is-winner");
      else if (match.score[1] > match.score[0]) awayName.classList.add("is-winner");
      else {
        homeName.classList.add("is-draw");
        awayName.classList.add("is-draw");
      }
    }
    info.append(teamNames);

    const form = document.createElement("form");
    form.className = "score-form";
    form.dataset.matchId = match.id;
    for (const [team, score, side] of [[home, match.score?.[0], "home"], [away, match.score?.[1], "away"]]) {
      const label = makeElement("label", "score-field", `${team.name} goals`);
      const input = makeElement("input", "score-input");
      input.type = "number";
      input.name = side;
      input.min = "0";
      input.max = "99";
      input.step = "1";
      input.required = true;
      input.value = score === undefined ? "" : String(score);
      input.setAttribute("aria-label", `${team.name} goals`);
      input.disabled = tournament.finished;
      label.append(input);
      form.append(label);
      if (side === "home") form.append(makeElement("span", "score-separator", "–"));
    }
    const saveButton = makeElement("button", "button button-primary", match.score ? "Update" : "Save score");
    saveButton.type = "submit";
    saveButton.disabled = tournament.finished;
    form.append(saveButton);
    card.append(info, form);
    fixtureList.append(card);
  }
}

function renderTeams() {
  const list = document.querySelector("#team-list");
  list.replaceChildren();
  tournament.teams.forEach((team, index) => {
    const details = document.createElement("details");
    details.className = "team-details";
    const summary = document.createElement("summary");
    summary.append(makeElement("span", "", team.name));
    const roster = document.createElement("ul");
    roster.className = "roster";
    if (team.players.length) {
      team.players.forEach((player) => roster.append(makeElement("li", "", player)));
    } else {
      roster.append(makeElement("li", "roster-empty", "No player names added"));
    }
    details.append(summary, roster);
    list.append(details);
  });
}

function renderTournament() {
  const scored = tournament.matches.filter((match) => match.score).length;
  setupView.hidden = true;
  tournamentView.hidden = false;
  document.querySelector("#tournament-summary").textContent = `${tournament.teams.length} teams · ${tournament.matches.length} matches · ${scored}/${tournament.matches.length} played`;
  document.querySelector("#match-progress").textContent = `${scored} of ${tournament.matches.length} results`;
  const finishButton = document.querySelector("#finish-tournament");
  finishButton.disabled = !tournament.finished && scored !== tournament.matches.length;
  finishButton.textContent = tournament.finished ? "View final results" : "Finish tournament";
  document.querySelector("#finish-hint").textContent = tournament.finished
    ? "Tournament complete. Results are saved on this device."
    : scored === tournament.matches.length ? "All results are in." : "Enter every score to finish the tournament.";

  document.querySelectorAll("[data-tab]").forEach((button) => {
    const selected = button.dataset.tab === activeTab;
    button.classList.toggle("is-active", selected);
    button.setAttribute("aria-selected", String(selected));
    document.querySelector(`#panel-${button.dataset.tab}`).hidden = !selected;
  });
  document.querySelectorAll("[data-filter]").forEach((button) => {
    const selected = button.dataset.filter === matchFilter;
    button.classList.toggle("is-active", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  renderFixtures();
  appendTable(document.querySelector("#leaderboard-table"), standings(), tournament.finished ? new Set(getChampions(standings()).map((row) => row.team.id)) : new Set());
  renderTeams();
}

function isValidTournament(value) {
  return value && Array.isArray(value.teams) && value.teams.length >= 2
    && Array.isArray(value.matches) && value.matches.length > 0
    && value.teams.every((team) => Number.isInteger(team.id) && typeof team.name === "string" && Array.isArray(team.players))
    && value.matches.every((match) => Number.isInteger(match.home) && Number.isInteger(match.away)
      && (match.score === null || (Array.isArray(match.score) && match.score.length === 2 && match.score.every((score) => Number.isInteger(score) && score >= 0))));
}

function loadTournament() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return;
    const parsed = JSON.parse(saved);
    if (!isValidTournament(parsed)) throw new Error("The saved tournament data is incomplete.");
    tournament = parsed;
    if (tournament.finished) renderResults();
    renderTournament();
    showStatus("Saved on this device");
  } catch (error) {
    showStatus("Could not load the saved tournament. You can create a new one.");
    console.error("Unable to load saved tournament", error);
  }
}

teamCountInput.addEventListener("input", () => {
  const count = Number(teamCountInput.value);
  if (Number.isInteger(count) && count >= 2 && count <= 20) buildTeamFields(count);
});

document.querySelector("#setup-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const count = Number(teamCountInput.value);
  const meetings = Number(meetingsInput.value);
  if (!Number.isInteger(count) || count < 2 || count > 20 || !Number.isInteger(meetings) || meetings < 1 || meetings > 10) return;
  const entries = Array.from(teamFields.querySelectorAll(".team-entry"));
  const teams = entries.map((entry, id) => ({
    id,
    name: entry.querySelector('[data-field="name"]').value.trim() || `Team ${id + 1}`,
    players: parsePlayers(entry.querySelector('[data-field="players"]').value),
  }));
  tournament = { teams, matches: makeFixtures(teams, meetings), finished: false };
  activeTab = "matches";
  matchFilter = "upcoming";
  persistTournament();
  renderTournament();
});

fixtureList.addEventListener("submit", (event) => {
  const form = event.target.closest("form[data-match-id]");
  if (!form) return;
  event.preventDefault();
  if (tournament.finished) return;
  const values = new FormData(form);
  const home = Number(values.get("home"));
  const away = Number(values.get("away"));
  if (!Number.isInteger(home) || !Number.isInteger(away) || home < 0 || away < 0 || home > 99 || away > 99) return;
  const match = tournament.matches.find((item) => item.id === form.dataset.matchId);
  if (!match) return;
  match.score = [home, away];
  persistTournament();
  renderTournament();
});

document.querySelectorAll("[data-tab]").forEach((button) => button.addEventListener("click", () => {
  activeTab = button.dataset.tab;
  renderTournament();
}));

document.querySelectorAll("[data-filter]").forEach((button) => button.addEventListener("click", () => {
  matchFilter = button.dataset.filter;
  renderTournament();
}));

document.querySelector("#finish-tournament").addEventListener("click", () => {
  if (!tournament || (!tournament.finished && tournament.matches.some((match) => !match.score))) return;
  if (!tournament.finished) {
    tournament.finished = true;
    persistTournament();
    renderTournament();
  }
  renderResults();
  resultsDialog.showModal();
});

document.querySelector("#close-results").addEventListener("click", () => resultsDialog.close());

document.querySelector("#new-tournament").addEventListener("click", () => {
  if (!window.confirm("Start a new tournament? This replaces the tournament saved on this device.")) return;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    showStatus("Could not clear the saved tournament.");
    console.error("Unable to clear saved tournament", error);
    return;
  }
  tournament = null;
  tournamentView.hidden = true;
  setupView.hidden = false;
  showStatus("");
  teamCountInput.value = "4";
  meetingsInput.value = "1";
  buildTeamFields(4);
});

buildTeamFields(Number(teamCountInput.value));
loadTournament();
