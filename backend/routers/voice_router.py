"""Voice parse routes."""

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session

from database import get_db
from routers.ai_consent import require_ai_consent
from routers.auth import get_current_user
from routers.rate_limit import rate_limited
from schemas.user import UserResponse
from schemas.voice import VoiceParseResponse
from services.rate_limiter import voice_limiter
from services.voice_parse_service import VoiceParseError, VoiceParseService

router = APIRouter(
    prefix="/voice", tags=["Voices"], dependencies=[Depends(get_current_user), Depends(require_ai_consent)]
)

# A voice note is a few seconds of AAC, well under 1 MB. 10 MB leaves room without letting
# anyone send a huge file through to Gemini.
MAX_AUDIO_BYTES = 10 * 1024 * 1024


@router.post("/parse", response_model=VoiceParseResponse, dependencies=[rate_limited(voice_limiter)])
async def parse_voice(
    file: UploadFile = File(...),
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> VoiceParseResponse:
    """Get voice parse for authenticated user"""

    audio_bytes = file.file.read(MAX_AUDIO_BYTES + 1)
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="That recording is too long. Try a shorter voice note.")
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Audio file is empty")

    mime_type = file.content_type or "audio/mp4"

    voice_parse_service = VoiceParseService()
    try:
        return voice_parse_service.parse(db, audio_bytes, mime_type)
    except VoiceParseError as e:
        raise HTTPException(status_code=502, detail=str(e))
