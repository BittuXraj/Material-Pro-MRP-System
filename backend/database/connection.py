
import mysql.connector
from mysql.connector import Error
from config import Config


def get_db_connection():
    try:
        connection = mysql.connector.connect(
            host=Config.DB_HOST,
            user=Config.DB_USER,
            password=Config.DB_PASSWORD,
            database=Config.DB_NAME,
            port=Config.DB_PORT,
            ssl_ca=Config.DB_SSL_CA,
            ssl_verify_cert=True,
            ssl_verify_identity=True
        )

        return connection

    except Error as error:
        print("Database connection error:", error)
        return None
