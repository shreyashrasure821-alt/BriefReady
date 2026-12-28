from sqlalchemy import inspect, text

from app.db.session import Base, engine
from app.db.models import User


def initialize_database():
    Base.metadata.create_all(bind=engine)
    return inspect(engine).get_table_names()


def check_database_connection():
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
    return True
