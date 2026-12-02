from flask import Flask, jsonify, request
from flask_cors import CORS
import requests
import os
import re
import json
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)
CORS(app)

API_KEY = os.getenv("STEAM_API_KEY")
STEAM_API = "https://api.steampowered.com"

DEFAULT_FRIENDS = []

FRIENDS_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "friends.json")
MAX_FRIENDS = 100

PERSONA_STATES = {
    0: "Offline",
    1: "Online",
    2: "Busy",
    3: "Away",
    4: "Snooze",
    5: "Looking to trade",
    6: "Looking to play",
}

STEAM_UNREACHABLE = "Couldn't reach Steam. Check your API key and connection."


def steam_get(path, params):
    try:
        response = requests.get(
            f"{STEAM_API}{path}",
            params={"key": API_KEY, "format": "json", **params},
            timeout=10,
        )
        response.raise_for_status()
        return response.json()
    except (requests.RequestException, ValueError):
        return None


def is_steamid(value):
    return value.isdigit() and len(value) == 17


def load_friends():
    try:
        with open(FRIENDS_FILE, encoding="utf-8") as f:
            data = json.load(f)
        return [s for s in data if isinstance(s, str) and is_steamid(s)]
    except (FileNotFoundError, ValueError, TypeError):
        return list(DEFAULT_FRIENDS)


def save_friends(steamids):
    with open(FRIENDS_FILE, "w", encoding="utf-8") as f:
        json.dump(steamids, f, indent=2)


def resolve_profile(text):
    text = text.strip()
    if is_steamid(text):
        return text

    match = re.search(r"steamcommunity\.com/profiles/(\d{17})(?:[/?#]|$)", text)
    if match:
        return match.group(1)

    match = re.search(r"steamcommunity\.com/id/([^/?#]+)", text)
    vanity = match.group(1) if match else text
    if not re.fullmatch(r"[A-Za-z0-9_-]{2,32}", vanity):
        return None

    data = steam_get("/ISteamUser/ResolveVanityURL/v0001/", {"vanityurl": vanity})
    if data and data.get("response", {}).get("success") == 1:
        return data["response"]["steamid"]
    return None


def build_friend_entries(steamids):
    players = get_player_summaries(steamids)
    if players is None:
        return None

    by_id = {p["steamid"]: p for p in players}
    friends = []
    for steamid in steamids:
        p = by_id.get(steamid)
        if not p:
            continue
        friends.append({
            "id": steamid,
            "name": p.get("personaname", steamid),
            "avatar": p.get("avatarmedium", ""),
            "status": PERSONA_STATES.get(p.get("personastate", 0), "Offline"),
            "game": p.get("gameextrainfo"),
        })
    return friends


def get_owned_games_raw(steamid):
    return steam_get(
        "/IPlayerService/GetOwnedGames/v0001/",
        {"steamid": steamid, "include_appinfo": True},
    )


def get_games(steamid):
    data = get_owned_games_raw(steamid)
    if data is None:
        return None
    return data.get("response", {})


def get_player_summaries(steamids):
    data = steam_get(
        "/ISteamUser/GetPlayerSummaries/v0002/",
        {"steamids": ",".join(steamids)},
    )
    if data is None:
        return None
    return data.get("response", {}).get("players", [])


def clean_games(data):
    simplified_games = []
    for game in data.get("games", []):
        minutes = game.get("playtime_forever", 0)
        icon_hash = game.get("img_icon_url", "")
        icon_url = (
            f"https://media.steampowered.com/steamcommunity/public/images/apps/{game['appid']}/{icon_hash}.jpg"
            if icon_hash
            else ""
        )
        simplified_games.append({
            "hours": minutes // 60,
            "minutes": minutes % 60,
            "total_minutes": minutes,
            "appid": game["appid"],
            "name": game.get("name", f"App {game['appid']}"),
            "img_icon_url": icon_url,
        })
    return simplified_games


def display_format(games):
    return [f"{game['name']} - {game['hours']} hours {game['minutes']} min" for game in games]


@app.route("/api/friends", methods=["GET"])
def get_friends():
    steamids = load_friends()
    if not steamids:
        return jsonify({"friends": []})

    friends = build_friend_entries(steamids)
    if friends is None:
        return jsonify({"error": STEAM_UNREACHABLE}), 502
    return jsonify({"friends": friends})


@app.route("/api/friends", methods=["POST"])
def add_friend():
    body = request.get_json(silent=True) or {}
    profile = str(body.get("profile", "")).strip()
    if not profile:
        return jsonify({"error": "Paste a Steam profile link or ID."}), 400

    steamid = resolve_profile(profile)
    if not steamid:
        return jsonify({"error": "Couldn't find that Steam profile."}), 404

    steamids = load_friends()
    if steamid in steamids:
        return jsonify({"error": "That friend is already in your list."}), 409
    if len(steamids) >= MAX_FRIENDS:
        return jsonify({"error": f"You can save up to {MAX_FRIENDS} friends."}), 400

    entries = build_friend_entries([steamid])
    if entries is None:
        return jsonify({"error": STEAM_UNREACHABLE}), 502
    if not entries:
        return jsonify({"error": "Couldn't find that Steam profile."}), 404

    steamids.append(steamid)
    save_friends(steamids)
    return jsonify({"friend": entries[0]}), 201


@app.route("/api/friends/<steamid>", methods=["DELETE"])
def remove_friend(steamid):
    steamids = load_friends()
    if steamid not in steamids:
        return jsonify({"error": "That friend isn't in your list."}), 404

    steamids.remove(steamid)
    save_friends(steamids)
    return jsonify({"removed": steamid})


@app.route("/api/library/<steamid>")
def get_library_json(steamid):
    if not is_steamid(steamid):
        return jsonify({"error": "That isn't a valid SteamID64."}), 400

    raw_game_data = get_games(steamid)
    if raw_game_data is None:
        return jsonify({"error": STEAM_UNREACHABLE}), 502
    if "games" not in raw_game_data:
        return jsonify({"error": "That library is private or empty."}), 400

    return jsonify({
        "Total Games": raw_game_data.get("game_count", 0),
        "games": display_format(clean_games(raw_game_data)),
    })


@app.route("/api/compare")
def compare_libraries():
    ids_param = request.args.get("ids", "")
    steamids = list(dict.fromkeys(s.strip() for s in ids_param.split(",") if s.strip()))

    if len(steamids) < 2 or len(steamids) > 4:
        return jsonify({"error": "Please provide between 2 and 4 different profiles."}), 400
    invalid = [s for s in steamids if not is_steamid(s)]
    if invalid:
        return jsonify({"error": f"Not a valid SteamID64: {', '.join(invalid)}"}), 400

    libraries = []
    for steamid in steamids:
        raw = get_games(steamid)
        if raw is None:
            return jsonify({"error": STEAM_UNREACHABLE}), 502
        if "games" not in raw:
            return jsonify({
                "error": f"Couldn't read the library for {steamid}. Make sure all profiles and their game details are public."
            }), 400
        libraries.append({game["appid"]: game for game in clean_games(raw)})

    common_games = []
    for appid, first in libraries[0].items():
        if all(appid in library for library in libraries[1:]):
            common_games.append({
                "appid": appid,
                "name": first["name"],
                "icon": first["img_icon_url"],
                "minutes": [library[appid]["total_minutes"] for library in libraries],
            })

    return jsonify({"common_games": common_games})


@app.route("/api/raw/<steamid>")
def get_raw(steamid):
    if not is_steamid(steamid):
        return jsonify({"error": "That isn't a valid SteamID64."}), 400
    data = get_owned_games_raw(steamid)
    if data is None:
        return jsonify({"error": STEAM_UNREACHABLE}), 502
    return jsonify(data)


if __name__ == "__main__":
    app.run(debug=True, port=5000)
