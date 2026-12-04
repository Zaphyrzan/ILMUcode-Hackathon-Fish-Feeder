"""python -m askkina starts the server.

Dev by default; set ASKKINA_ENV=production to disable auto-reload. For
production hosting, prefer running uvicorn directly:
    uvicorn askkina.api:app --host 0.0.0.0 --port 8787
"""
import os

import uvicorn
from . import config

if __name__ == "__main__":
    production = os.environ.get("ASKKINA_ENV", "").lower() == "production"
    uvicorn.run(
        "askkina.api:app",
        host=config.HOST,
        port=config.PORT,
        reload=not production,
    )
