#!/usr/bin/env python3
"""Write the Dashboard Last refresh cells in America/Chicago time.

Used by the Sunday sync and by manual runs. A missing GOOGLE_SA_JSON does not
fail the sync; the cell is left as it is and a log line says why.
"""
import os
import sys
from datetime import datetime
from zoneinfo import ZoneInfo

SHEET_ID = "1KxI0vXzZNd9DsTnbP5AiXnbbcJjRIxTpRw7Poz6cj_8"
# Dashboard columns: B is the time, C is Success or Failed.
CELLS = {
    "ads": ("Dashboard!B12", "Dashboard!C12"),
    "photos": ("Dashboard!B13", "Dashboard!C13"),
}


def main():
    job = sys.argv[1] if len(sys.argv) > 1 else "ads"
    status = (sys.argv[2] if len(sys.argv) > 2 else "success").lower()
    if job not in CELLS:
        print("LOG: unknown dashboard job %r" % job)
        return
    when_cell, result_cell = CELLS[job]
    stamp = datetime.now(ZoneInfo("America/Chicago")).strftime("%Y-%m-%d %I:%M %p CT")
    result = "Success" if status == "success" else "Failed"
    raw = os.environ.get("GOOGLE_SA_JSON", "").strip()
    if not raw:
        print("LOG: GOOGLE_SA_JSON is not set, so Dashboard %s was not updated." % when_cell)
        return
    import json
    from google.oauth2 import service_account
    from googleapiclient.discovery import build
    info = json.loads(raw)
    creds = service_account.Credentials.from_service_account_info(
        info, scopes=["https://www.googleapis.com/auth/spreadsheets"])
    svc = build("sheets", "v4", credentials=creds, cache_discovery=False)
    svc.spreadsheets().values().batchUpdate(
        spreadsheetId=SHEET_ID,
        body={
            "valueInputOption": "RAW",
            "data": [
                {"range": when_cell, "values": [[stamp]]},
                {"range": result_cell, "values": [[result]]},
            ],
        },
    ).execute()
    print("dashboard", job, stamp, result)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print("LOG: could not update Dashboard Last refresh:", exc)
