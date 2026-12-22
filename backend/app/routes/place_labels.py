from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from app.routes.auth import fail, guard, verify_bearer_token
from app.services.place_labels import PickedPoint, PlaceLabel, coordinate_key, labels_for_user, save_labels

router = APIRouter(prefix="/auth/place-labels", tags=["places"], dependencies=[Depends(guard)])


class ImportedLabels(BaseModel):
    labels: list[PlaceLabel] = Field(max_length=200)


@router.get("")
async def list_labels(request: Request):
    db = request.app.state.chrok.db
    uid = await verify_bearer_token(request, db)
    if uid is None:
        return fail("not_signed_in")
    return {"ok": True, "placeLabels": await labels_for_user(db, uid)}


async def update(request, labels, import_only=False):
    db = request.app.state.chrok.db
    uid = await verify_bearer_token(request, db)
    if uid is None:
        return fail("not_signed_in")
    try:
        items = await save_labels(db, uid, labels, import_only)
    except ValueError as exc:
        return fail(str(exc))
    return {"ok": True, "placeLabels": items}


@router.post("")
async def save_label(request: Request, payload: PlaceLabel):
    return await update(request, [payload])


@router.post("/import")
async def import_labels(request: Request, payload: ImportedLabels):
    return await update(request, payload.labels, import_only=True)


@router.post("/remove")
async def remove_label(request: Request, payload: PickedPoint):
    db = request.app.state.chrok.db
    uid = await verify_bearer_token(request, db)
    if uid is None:
        return fail("not_signed_in")
    await db.execute("DELETE FROM place_labels WHERE user_id=$1 AND place_key=$2", uid, coordinate_key(payload.point))
    return {"ok": True, "placeLabels": await labels_for_user(db, uid)}
