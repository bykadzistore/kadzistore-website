#!/usr/bin/env python3
from pathlib import Path

OLD_PROJECT_ID = "vpuaihznkswrpsqxgcvm"
NEW_PROJECT_ID = "yyqryyhrxnscvtyfcoqt"

FILES = (
    "index.html",
    "vercel.json",
    "admin-app.js",
    "web-auth.js",
    "telegram-miniapp-source.html",
)

def main() -> None:
    root = Path(__file__).resolve().parent
    total = 0

    for relative_path in FILES:
        path = root / relative_path
        if not path.is_file():
            raise FileNotFoundError(
                f"Required repository file was not found: {relative_path}. "
                "Place this script in the repository root."
            )

        original = path.read_text(encoding="utf-8")
        count = original.count(OLD_PROJECT_ID)

        if count:
            updated = original.replace(OLD_PROJECT_ID, NEW_PROJECT_ID)
            path.write_text(updated, encoding="utf-8", newline="")
            print(f"UPDATED  {relative_path}: {count} replacement(s)")
            total += count
        else:
            if NEW_PROJECT_ID in original:
                print(f"ALREADY  {relative_path}: already points to Europe")
            else:
                print(f"CHECK    {relative_path}: source project ID not found")

    print(f"\nTotal replacements: {total}")
    print(f"New Supabase project: {NEW_PROJECT_ID}")
    print("Seoul project was not changed.")

if __name__ == "__main__":
    main()
