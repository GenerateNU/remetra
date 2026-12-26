"""Chatbot routes."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from database import get_db
from routers.ai_consent import require_ai_consent
from routers.auth import get_current_user
from routers.rate_limit import rate_limited
from schemas.chat import ChatRequest, ChatResponse
from services.chat_service import ChatError, ChatService
from services.rate_limiter import chat_limiter

router = APIRouter(prefix="/chat", tags=["Chat"], dependencies=[Depends(get_current_user), Depends(require_ai_consent)])


@router.post("", response_model=ChatResponse, dependencies=[rate_limited(chat_limiter)])
async def ask_chatbot(
    payload: ChatRequest,
    db: Session = Depends(get_db),
) -> ChatResponse:
    """Answer the authenticated user's question about their own logs. Nothing is persisted."""
    chat_service = ChatService()
    try:
        # ask() makes blocking DB and Gemini calls; running it in a worker thread keeps the event loop free
        # for other requests. run_in_threadpool copies the request context, so current_username carries over.
        return await run_in_threadpool(chat_service.ask, db, payload.question)
    except ChatError as e:
        raise HTTPException(status_code=502, detail=str(e))
