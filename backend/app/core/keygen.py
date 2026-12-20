"""Print a strong random value for IDENTRIX_SECRET_KEY.

Usage:  python -m app.core.keygen
"""

import secrets

if __name__ == "__main__":
    print(secrets.token_urlsafe(48))
