"""python -m askkina starts the dev server."""
import uvicorn
from . import config

if __name__ == "__main__":
    uvicorn.run("askkina.api:app", host=config.HOST, port=config.PORT, reload=True)
