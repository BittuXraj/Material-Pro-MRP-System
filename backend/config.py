
import os
from dotenv import load_dotenv

# Load environment variables from backend/.env
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))


class Config:
    DB_HOST = os.getenv("DB_HOST", "localhost")
    DB_USER = os.getenv("DB_USER", "root")
    DB_PASSWORD = os.getenv("DB_PASSWORD")
    DB_NAME = os.getenv("DB_NAME", "material_pro")
    DB_PORT = int(os.getenv("DB_PORT", "3306"))

DB_SSL_CA = os.getenv(
    "DB_SSL_CA",
    os.path.join(BASE_DIR, "isrgrootx1.pem")
)