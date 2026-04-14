from pydantic import BaseModel
from typing import Optional


class PersonOut(BaseModel):
    id: int
    name: str
    nickname: Optional[str] = None
    user_id: Optional[str] = None
    phone: Optional[str] = None
    image_path: str
    sound_path: Optional[str] = None
    item_sounds: dict = {}
    sort_order: int
    active: int
    is_guest: int = 0
    host_id: Optional[int] = None


class PersonCreate(BaseModel):
    name: str
    image_path: Optional[str] = None


class PersonUpdate(BaseModel):
    name: Optional[str] = None
    nickname: Optional[str] = None
    user_id: Optional[str] = None
    phone: Optional[str] = None
    image_path: Optional[str] = None
    sound_path: Optional[str] = None
    sort_order: Optional[int] = None
    active: Optional[int] = None
    is_guest: Optional[int] = None
    host_id: Optional[int] = None


class GuestCreate(BaseModel):
    name: str
    phone: str
    host_id: Optional[int] = None


class ItemOut(BaseModel):
    id: int
    name: str
    price: float
    icon: str
    icon_path: Optional[str] = None
    sound_path: Optional[str] = None
    sort_order: int
    active: int


class ItemCreate(BaseModel):
    name: str
    price: float = 0.0
    icon: str = "🥤"


class ItemUpdate(BaseModel):
    name: Optional[str] = None
    price: Optional[float] = None
    icon: Optional[str] = None
    icon_path: Optional[str] = None
    sound_path: Optional[str] = None
    sort_order: Optional[int] = None
    active: Optional[int] = None


class RegistrationCreate(BaseModel):
    person_id: int
    item_id: int


class DrinkEvent(BaseModel):
    event_id: str
    person_id: int
    item_id: int
    quantity: int = 1
    action_type: str = "add"
    taken_at_client: Optional[str] = None
    original_event_id: Optional[str] = None


class RegistrationOut(BaseModel):
    id: int
    person_id: int
    item_id: int
    item_name: str
    item_icon: str
    quantity: int
    action_type: str
    created_at: str
    event_id: Optional[str] = None


class LeaderboardEntry(BaseModel):
    person_id: int
    name: str
    image_path: str
    total: int
    breakdown: dict[str, int]


class PinVerify(BaseModel):
    pin: str


class PinSet(BaseModel):
    pin: str
