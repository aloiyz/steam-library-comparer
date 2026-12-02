import { useState, useEffect } from 'react';
import './App.css';

const API_BASE = "http://localhost:5000";
const MIN_PLAYERS = 2;
const MAX_PLAYERS = 4;

/* Paste-links form is disabled for now (see the commented-out form below).
const PLAYER_NUMBERS = [1, 2, 3, 4];

function extractSteamID(url) {
  const match = url.match(/steamcommunity\.com\/profiles\/(\d{17})(?:[/?#]|$)/);
  return match ? match[1] : null;
}
*/

function formatTime(minutes) {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hours}h ${mins}m`;
}

function getCombined(game) {
  return game.minutes.reduce((sum, m) => sum + m, 0);
}

const PAGES = [
  { id: "compare", label: "Compare" },
  { id: "suggested", label: "Suggested" },
];

function App() {
  const [page, setPage] = useState("compare");
  const [friends, setFriends] = useState([]);
  const [friendsLoading, setFriendsLoading] = useState(true);
  const [friendsError, setFriendsError] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);

  const [managing, setManaging] = useState(false);
  const [newFriend, setNewFriend] = useState("");
  const [adding, setAdding] = useState(false);
  const [manageError, setManageError] = useState("");

  const [commonGames, setCommonGames] = useState([]);
  const [comparedPlayers, setComparedPlayers] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sortBy, setSortBy] = useState("combined");
  const [sortDirection, setSortDirection] = useState("desc");

  useEffect(() => {
    fetch(`${API_BASE}/api/friends`)
      .then(res => res.json())
      .then(data => {
        if (data.error) setFriendsError(data.error);
        else setFriends(data.friends);
      })
      .catch(() => setFriendsError("Couldn't load friends. Is the backend running?"))
      .finally(() => setFriendsLoading(false));
  }, []);

  function toggleFriend(id) {
    setSelectedIds(prev => {
      if (prev.includes(id)) return prev.filter(x => x !== id);
      if (prev.length >= MAX_PLAYERS) return prev;
      return [...prev, id];
    });
  }

  function toggleManaging() {
    setManaging(prev => !prev);
    setManageError("");
    setNewFriend("");
  }

  function addFriend(event) {
    event.preventDefault();
    const profile = newFriend.trim();
    if (!profile) return;

    setManageError("");
    setAdding(true);
    fetch(`${API_BASE}/api/friends`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profile }),
    })
      .then(res => res.json())
      .then(data => {
        if (data.error) {
          setManageError(data.error);
          return;
        }
        setFriends(prev => [...prev, data.friend]);
        setFriendsError("");
        setNewFriend("");
      })
      .catch(() => setManageError("Couldn't add friend. Is the backend running?"))
      .finally(() => setAdding(false));
  }

  function removeFriend(id) {
    setManageError("");
    fetch(`${API_BASE}/api/friends/${id}`, { method: "DELETE" })
      .then(res => res.json())
      .then(data => {
        if (data.error) {
          setManageError(data.error);
          return;
        }
        setFriends(prev => prev.filter(f => f.id !== id));
        setSelectedIds(prev => prev.filter(x => x !== id));
      })
      .catch(() => setManageError("Couldn't remove friend. Is the backend running?"));
  }

  function runComparison(players) {
    setError("");
    setLoading(true);
    const ids = players.map(p => p.id);

    fetch(`${API_BASE}/api/compare?ids=${ids.join(",")}`)
      .then(res => res.json())
      .then(data => {
        if (data.error) {
          setError(data.error);
          return;
        }
        setCommonGames(data.common_games);
        setComparedPlayers(players);
        setSortBy("combined");
        setSortDirection("desc");
      })
      .catch(() => setError("Something went wrong. Is the backend running?"))
      .finally(() => setLoading(false));
  }

  function compareSelected() {
    const players = selectedIds.map(id => ({
      id,
      name: friends.find(f => f.id === id)?.name ?? id,
    }));
    runComparison(players);
  }

  /* Paste-links form is disabled for now.
  function handleSubmit(event) {
    event.preventDefault();
    setError("");

    const players = [];
    for (const number of PLAYER_NUMBERS) {
      const url = event.target[`user-${number}`].value.trim();
      if (url === "") continue;

      const id = extractSteamID(url);
      if (!id) {
        setError(`The link for User ${number} isn't a valid Steam profile URL.`);
        return;
      }
      const friend = friends.find(f => f.id === id);
      players.push({ id, name: friend ? friend.name : `User ${number}` });
    }

    if (players.length < MIN_PLAYERS) {
      setError("Please enter at least two profile links.");
      return;
    }

    const ids = players.map(player => player.id);
    if (new Set(ids).size !== ids.length) {
      setError("The same profile was entered more than once.");
      return;
    }

    runComparison(players);
  }
  */

  function getPlaytime(game) {
    if (sortBy === "combined") return getCombined(game);
    return game.minutes[Number(sortBy)];
  }

  const sortedGames = [...commonGames].sort((a, b) => {
    const difference = sortBy === "name"
      ? a.name.localeCompare(b.name)
      : getPlaytime(a) - getPlaytime(b);
    return sortDirection === "asc" ? difference : -difference;
  });

  return (
    <div className="app">
      <div className="header">
        <h1>Steam Library Comparer</h1>
      </div>

      <nav className="page-nav" aria-label="Pages">
        {PAGES.map(p => (
          <button
            key={p.id}
            type="button"
            className={`page-tab${page === p.id ? " active" : ""}`}
            onClick={() => setPage(p.id)}
            aria-current={page === p.id ? "page" : undefined}
          >
            {p.label}
          </button>
        ))}
      </nav>

      <div className="layout">
        <aside className="sidebar">
          <div className="sidebar-header">
            <h2>{managing ? "Manage friends" : "Build your party"}</h2>
            {!managing && (
              <span className="party-count">{selectedIds.length}/{MAX_PLAYERS}</span>
            )}
          </div>
          <p className="sidebar-hint">
            {managing
              ? "Paste a Steam profile link to add a friend, or remove one below."
              : "Pick 2–4 friends to compare."}
          </p>

          {managing && (
            <form className="add-friend" onSubmit={addFriend}>
              <input
                type="text"
                value={newFriend}
                onChange={e => setNewFriend(e.target.value)}
                placeholder="steamcommunity.com/id/…"
                aria-label="Steam profile link or ID"
                disabled={adding}
              />
              <button type="submit" disabled={adding || !newFriend.trim()}>
                {adding ? "Adding…" : "Add"}
              </button>
            </form>
          )}
          {managing && manageError && <p className="error">{manageError}</p>}

          {friendsLoading && <p className="sidebar-hint">Loading friends…</p>}
          {friendsError && <p className="error">{friendsError}</p>}
          {!friendsLoading && !friendsError && friends.length === 0 && !managing && (
            <p className="sidebar-hint">No friends yet. Click "Manage friends" to add some.</p>
          )}

          <ul className="friend-list">
            {friends.map(friend => {
              const selected = selectedIds.includes(friend.id);
              const full = !selected && selectedIds.length >= MAX_PLAYERS;
              const dotClass = friend.game ? "in-game" : friend.status !== "Offline" ? "online" : "";

              const details = (
                <>
                  <span className="friend-avatar-wrap">
                    {friend.avatar
                      ? <img className="friend-avatar" src={friend.avatar} alt="" />
                      : <span className="friend-avatar" />}
                    <span className={`status-dot ${dotClass}`} />
                  </span>
                  <span className="friend-info">
                    <span className="friend-name">{friend.name}</span>
                    <span className={`friend-status ${dotClass}`}>
                      {friend.game ? `Playing ${friend.game}` : friend.status}
                    </span>
                  </span>
                </>
              );

              return (
                <li key={friend.id}>
                  {managing ? (
                    <div className="friend">
                      {details}
                      <button
                        type="button"
                        className="friend-remove"
                        onClick={() => removeFriend(friend.id)}
                        aria-label={`Remove ${friend.name}`}
                        title="Remove friend"
                      >
                        ×
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className={`friend${selected ? " selected" : ""}`}
                      onClick={() => toggleFriend(friend.id)}
                      disabled={full}
                      aria-pressed={selected}
                    >
                      {details}
                      <span className="friend-check" aria-hidden="true">{selected ? "✓" : "+"}</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="sidebar-actions">
            {!managing && (
              <button
                className="compare-selected"
                onClick={compareSelected}
                disabled={selectedIds.length < MIN_PLAYERS || loading}
              >
                {loading ? "Comparing…" : `Compare ${selectedIds.length} libraries`}
              </button>
            )}
            <button type="button" className="manage-friends" onClick={toggleManaging}>
              {managing ? "Done" : "+ Manage friends"}
            </button>
          </div>
        </aside>

        {page === "suggested" && <main className="container" />}

        {page === "compare" && (
        <main className="container">
          <div className="panel">
            <p>
              Welcome to Steam Library Comparer! Pick 2–4 friends from the sidebar and hit
              compare. Use "Manage friends" to add someone by pasting their Steam profile link.
              Profiles <strong><em>MUST</em></strong> be set to public for this to work.
            </p>
            <img
              className="tutorial-gif"
              src="/copy-profile-link.gif"
              alt="How to copy a Steam profile link"
            />
          </div>

          {/* Paste-links form is disabled for now.
          <form onSubmit={handleSubmit} className="panel">
            <fieldset>
              <legend>Paste Links Here</legend>
              {PLAYER_NUMBERS.map(number => (
                <div key={number}>
                  <label htmlFor={`user-${number}`}>
                    Steam User {number}{number > MIN_PLAYERS && " (optional)"}:
                  </label>
                  <br />
                  <input
                    type="text"
                    id={`user-${number}`}
                    name={`user-${number}`}
                    placeholder={`Paste User ${number} URL here`}
                  />
                </div>
              ))}
            </fieldset>
            <button type="submit" disabled={loading}>
              {loading ? "Comparing…" : "Compare Libraries"}
            </button>
          </form>
          */}

          {error && <p className="error">{error}</p>}

          {comparedPlayers && (
            <div className="panel">
              <h2>Games in Common ({commonGames.length})</h2>
              <p className="compared-names">
                {comparedPlayers.map(p => p.name).join(" · ")}
              </p>

              <div className="sort-controls">
                <label htmlFor="sort-by">Sort by: </label>
                <select
                  id="sort-by"
                  value={sortBy}
                  onChange={e => {
                    setSortBy(e.target.value);
                    setSortDirection(e.target.value === "name" ? "asc" : "desc");
                  }}
                >
                  <option value="combined">Combined time</option>
                  {comparedPlayers.map((player, i) => (
                    <option key={player.id} value={i}>
                      {player.name}'s time
                    </option>
                  ))}
                  <option value="name">Name</option>
                </select>

                <select
                  value={sortDirection}
                  onChange={e => setSortDirection(e.target.value)}
                >
                  <option value="desc">{sortBy === "name" ? "Z to A" : "Most to least"}</option>
                  <option value="asc">{sortBy === "name" ? "A to Z" : "Least to most"}</option>
                </select>
              </div>

              <div className="table-wrap">
                <table className="game-table">
                  <thead>
                    <tr>
                      <th scope="col" className={sortBy === "name" ? "sorted" : ""}>Game</th>
                      {comparedPlayers.map((player, i) => (
                        <th
                          key={player.id}
                          scope="col"
                          className={`time-col${sortBy === String(i) ? " sorted" : ""}`}
                        >
                          {player.name}
                        </th>
                      ))}
                      <th scope="col" className={`time-col${sortBy === "combined" ? " sorted" : ""}`}>
                        Combined
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedGames.map(game => (
                      <tr key={game.appid}>
                        <th scope="row" className={sortBy === "name" ? "sorted" : ""}>
                          <span className="game-cell">
                            {game.icon
                              ? <img className="game-icon" src={game.icon} alt="" />
                              : <span className="game-icon" />}
                            <span className="game-name">{game.name}</span>
                          </span>
                        </th>
                        {game.minutes.map((m, i) => (
                          <td
                            key={comparedPlayers[i].id}
                            className={`time-col${sortBy === String(i) ? " sorted" : ""}${m === 0 ? " unplayed" : ""}`}
                          >
                            {formatTime(m)}
                          </td>
                        ))}
                        <td className={`time-col combined${sortBy === "combined" ? " sorted" : ""}`}>
                          {formatTime(getCombined(game))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
        )}
      </div>
    </div>
  );
}

export default App;
