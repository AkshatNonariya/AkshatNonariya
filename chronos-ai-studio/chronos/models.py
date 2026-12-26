from typing import Literal
from pydantic import BaseModel, Field, HttpUrl, field_validator

class Source(BaseModel):
    label: str = Field(min_length=1, max_length=160)
    url: HttpUrl | None = None
    note: str = Field(min_length=3, max_length=5000)

class Brief(BaseModel):
    topic: str = Field(min_length=3, max_length=180)
    niche: str = Field(default="Mixed", max_length=60)
    audience: str = Field(default="Curious general audience", max_length=180)
    style: str = "Hybrid"
    language: str = "English"
    minutes: int = Field(default=5, ge=4, le=8)
    sources: list[Source] = Field(default_factory=list, max_length=12)
    preview: bool = False
    visual_engine: Literal['auto','motion','blender','wan'] = 'motion'
    voice_engine: Literal['flite','piper'] = 'flite'

    @field_validator("style")
    @classmethod
    def style_only(cls, val):
        if val != "Hybrid":
            raise ValueError("This build supports Hybrid animation")
        return val

    @field_validator("language")
    @classmethod
    def lang_only(cls, val):
        if val != "English":
            raise ValueError("This build supports English narration")
        return val

class Decision(BaseModel):
    approve: bool
    revision: int = Field(ge=0)
    note: str = Field(default="", max_length=1500)

class Scene(BaseModel):
    title: str = Field(min_length=1, max_length=90)
    narration: str = Field(min_length=5, max_length=3500)
    visual: str = Field(min_length=1, max_length=220)
    source_ids: list[int] = Field(default_factory=list, max_length=12)
