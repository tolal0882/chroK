from typing import Literal

from pydantic import BaseModel, Field, field_validator

PlaceType = Literal["home", "school", "university", "work", "shop", "other"]


class PickedPoint(BaseModel):
    point: tuple[float, float]

    @field_validator("point")
    @classmethod
    def valid_point(cls, point):
        if not (-90 <= point[0] <= 90 and -180 <= point[1] <= 180):
            raise ValueError("invalid_point")
        return point


class PlaceLabel(PickedPoint):
    label: str = Field(min_length=1, max_length=80)
    name: str = Field(min_length=1, max_length=160)
    type: PlaceType
    custom_type: str | None = Field(default=None, alias="customType", max_length=60)

    @field_validator("custom_type")
    @classmethod
    def normalize_custom_type(cls, value, info):
        if value and info.data.get("type") == "other":
            return value.strip() or None
        return None


def coordinate_key(point):
    return ",".join(f"{coordinate:.5f}" for coordinate in point)


async def labels_for_user(db, uid):
    rows = await db.fetch("""
        SELECT id,label,name,type,custom_type,latitude,longitude
        FROM place_labels WHERE user_id=$1 ORDER BY id DESC
    """, uid)
    return [
        {"id": str(row["id"]), "label": row["label"], "name": row["name"], "type": row["type"],
         "customType": row["custom_type"], "point": [row["latitude"], row["longitude"]]}
        for row in rows
    ]


async def save_labels(db, uid, labels, import_only=False):
    async with db.acquire() as conn, conn.transaction():
        await conn.fetchval("SELECT id FROM users WHERE id=$1 FOR UPDATE", uid)
        keys = await conn.fetch("SELECT place_key FROM place_labels WHERE user_id=$1", uid)
        existing = {row["place_key"] for row in keys}
        for item in labels:
            key = coordinate_key(item.point)
            if key in existing and import_only:
                continue
            if key not in existing and len(existing) >= 200:
                raise ValueError("place_label_limit")
            label = item.label.strip()
            if not label:
                raise ValueError("place_label_invalid")
            await conn.execute("""
                INSERT INTO place_labels(user_id,place_key,label,name,type,latitude,longitude,custom_type)
                VALUES($1,$2,$3,$4,$5,$6,$7,$8)
                ON CONFLICT(user_id,place_key) DO UPDATE
                SET label=excluded.label,name=excluded.name,type=excluded.type,
                    latitude=excluded.latitude,longitude=excluded.longitude,custom_type=excluded.custom_type
            """, uid, key, label, item.name, item.type, *item.point, item.custom_type)
            existing.add(key)
    return await labels_for_user(db, uid)
