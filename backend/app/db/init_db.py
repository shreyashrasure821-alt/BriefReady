from sqlalchemy import inspect, text

from app.db.session import Base, engine
from app.db.models import User


def initialize_database():
    Base.metadata.create_all(bind=engine)
    columns = {column["name"] for column in inspect(engine).get_columns("users")}
    dialect = engine.dialect.name
    boolean_default = "FALSE" if dialect == "postgresql" else "0"
    migrations = {
        "privacy_accepted": f"BOOLEAN NOT NULL DEFAULT {boolean_default}",
        "privacy_version": "VARCHAR(30) NOT NULL DEFAULT '1.0'",
        "privacy_accepted_at": "TIMESTAMP WITH TIME ZONE NULL",
    }
    with engine.begin() as connection:
        for name, definition in migrations.items():
            if name not in columns:
                connection.execute(text(f"ALTER TABLE users ADD COLUMN {name} {definition}"))
        if "privacy_accepted" not in columns:
            # Older signup accepted both posted documents with one required checkbox.
            connection.execute(text(
                "UPDATE users SET privacy_accepted = terms_accepted, "
                "privacy_version = terms_version, privacy_accepted_at = terms_accepted_at"
            ))
    return inspect(engine).get_table_names()


def check_database_connection():
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
    return True
