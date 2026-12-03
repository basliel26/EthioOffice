import io
import re
import uuid
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Query, Response, UploadFile, File, Form, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.api.deps import get_current_user
from app.models.user import User
from app.models.letter import (
    LetterDirection,
    LetterStatus,
    LetterConfidentiality,
    LetterUrgency,
    DeliveryMethod,
)
from app.schemas.letter import (
    LetterCreate,
    LetterUpdate,
    LetterResponse,
    LetterDetailResponse,
    LetterRoutingCreate,
    LetterRoutingComplete,
    LetterRoutingResponse,
    LetterApprovalRequest,
    LetterDispatchRequest,
    LetterAnalyticsSummary,
    LetterSequenceResponse,
    LetterSequenceUpdate,
    LetterScanPdfResponse,
)
from app.schemas.letter_attachment import LetterAttachmentCreate, LetterAttachmentResponse
from app.services.letter_service import LetterService
from app.services.capability_service import require_capability, Capability

router = APIRouter(dependencies=[Depends(require_capability(Capability.LETTER_REGISTRY))])


@router.get("/analytics/summary", response_model=LetterAnalyticsSummary)
def get_letter_analytics(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Get executive-level metrics and SLA status for the organization's official letter registry.
    """
    return LetterService.get_analytics_summary(db=db, user=current_user)


@router.get("/sequences", response_model=List[LetterSequenceResponse])
def list_letter_sequences(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    List active reference number sequence configurations for the organization.
    """
    return LetterService.list_sequences(db=db, user=current_user)


@router.put("/sequences", response_model=LetterSequenceResponse)
def configure_letter_sequence(
    payload: LetterSequenceUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Create or update reference numbering prefix and pattern for a department, direction, and fiscal year.
    Requires Organization Administrator privileges.
    """
    return LetterService.upsert_sequence(db=db, user=current_user, payload=payload)


@router.post("/scan-to-pdf", response_model=LetterScanPdfResponse, status_code=status.HTTP_201_CREATED)
async def scan_pages_to_pdf(
    files: List[UploadFile] = File(..., description="One or more scanned page images or PDF files"),
    filename: Optional[str] = Form(None),
    drive_type: str = Form("COMPANY"),
    department_id: Optional[uuid.UUID] = Form(None),
    letter_id: Optional[uuid.UUID] = Form(None),
    attachment_type: str = Form("PRIMARY_SIGNED_PDF"),
    notes: Optional[str] = Form(None),
    extract_ocr: bool = Form(True),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Combines uploaded/camera-captured letter pages (JPG, PNG, WEBP, TIFF, PDF) into a
    single multi-page PDF saved in Drive, indexes text via OCR, and optionally attaches
    the PDF to a letter record.
    """
    if not files:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="At least one scanned page or PDF is required")
    if len(files) > 40:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Maximum 40 pages per scan batch")
    if not re.match(r"^(PRIMARY_SIGNED_PDF|SUPPORTING_DOCUMENT|ANNEX)$", attachment_type):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid attachment_type")

    file_items = []
    for f in files:
        raw = await f.read()
        if raw:
            file_items.append((f.filename or "scan.jpg", raw))

    if not file_items:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded scan files were empty")

    return LetterService.scan_and_save_pdf(
        db=db,
        org_id=current_user.organization_id,
        actor=current_user,
        file_items=file_items,
        filename=filename,
        drive_type=drive_type,
        department_id=department_id,
        letter_id=letter_id,
        attachment_type=attachment_type,
        notes=notes,
        extract_ocr=extract_ocr,
    )


@router.get("/export")
def export_letter_registry_ledger(
    direction: Optional[LetterDirection] = Query(None),
    status: Optional[LetterStatus] = Query(None),
    confidentiality: Optional[LetterConfidentiality] = Query(None),
    urgency: Optional[LetterUrgency] = Query(None),
    department_id: Optional[uuid.UUID] = Query(None),
    ethiopian_year: Optional[int] = Query(None),
    search: Optional[str] = Query(None),
    is_overdue: Optional[bool] = Query(None),
    assigned_to_me: Optional[bool] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Export filtered official correspondence ledger as an Excel (.xlsx) workbook."""
    xlsx_bytes = LetterService.export_ledger_xlsx(
        db=db,
        user=current_user,
        direction=direction,
        status_filter=status,
        confidentiality=confidentiality,
        urgency=urgency,
        department_id=department_id,
        ethiopian_year=ethiopian_year,
        search=search,
        is_overdue=is_overdue,
        assigned_to_me=assigned_to_me,
    )
    return StreamingResponse(
        io.BytesIO(xlsx_bytes),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="EthioOffice_Letter_Registry.xlsx"'},
    )


@router.get("", response_model=List[LetterResponse])
def list_letters(
    response: Response,
    direction: Optional[LetterDirection] = Query(None, description="Filter by direction: INWARD, OUTWARD, INTERNAL_MEMO"),
    status: Optional[LetterStatus] = Query(None, description="Filter by status"),
    confidentiality: Optional[LetterConfidentiality] = Query(None, description="Filter by security classification"),
    urgency: Optional[LetterUrgency] = Query(None, description="Filter by urgency level"),
    department_id: Optional[uuid.UUID] = Query(None, description="Filter by issuing/owning department"),
    ethiopian_year: Optional[int] = Query(None, description="Filter by Ethiopian fiscal year (e.g. 2018)"),
    search: Optional[str] = Query(None, description="Search by ref number, subject, sender, or recipient (Amharic normalized)"),
    is_overdue: Optional[bool] = Query(None, description="Filter letters breaching Ethiopian working day SLA"),
    assigned_to_me: Optional[bool] = Query(None, description="Filter letters assigned or routed directly to current user"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    List and search official corporate letter registry records with RBAC security clearance.
    """
    items, total = LetterService.list_letters_with_count(
        db=db,
        user=current_user,
        direction=direction,
        status_filter=status,
        confidentiality=confidentiality,
        urgency=urgency,
        department_id=department_id,
        ethiopian_year=ethiopian_year,
        search=search,
        is_overdue=is_overdue,
        assigned_to_me=assigned_to_me,
        limit=limit,
        offset=offset,
    )
    response.headers["X-Total-Count"] = str(total)
    return items


@router.post("", response_model=LetterResponse)
def create_letter(
    payload: LetterCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Register an official inward, outward, or internal letter with atomic sequence numbering and Ethiopian Calendar SLA.
    """
    letter = LetterService.register_letter(db=db, user=current_user, payload=payload)
    detail = LetterService.get_letter_detail(db=db, user=current_user, letter_id=letter.id)
    return detail


@router.get("/{id}", response_model=LetterDetailResponse)
def get_letter_detail(
    id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Retrieve full letter details, including departmental routing history and attachment metadata.
    """
    return LetterService.get_letter_detail(db=db, user=current_user, letter_id=id)


@router.patch("/{id}", response_model=LetterResponse)
def update_letter(
    id: uuid.UUID,
    payload: LetterUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Update editable fields of an open or draft letter.
    """
    letter = LetterService.update_letter(db=db, user=current_user, letter_id=id, payload=payload)
    return LetterService.get_letter_detail(db=db, user=current_user, letter_id=letter.id)


@router.post("/{id}/submit", response_model=LetterResponse)
def submit_letter_for_approval(
    id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Submit an outward draft letter for manager/administrator approval.
    """
    letter = LetterService.submit_for_approval(db=db, user=current_user, letter_id=id)
    return LetterService.get_letter_detail(db=db, user=current_user, letter_id=letter.id)


@router.post("/{id}/approve", response_model=LetterResponse)
def approve_letter(
    id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Approve an outward letter draft. Requires Organization Admin or Department Lead privilege.
    """
    letter = LetterService.approve_letter(db=db, user=current_user, letter_id=id)
    return LetterService.get_letter_detail(db=db, user=current_user, letter_id=letter.id)


@router.post("/{id}/reject", response_model=LetterResponse)
def reject_letter(
    id: uuid.UUID,
    payload: LetterApprovalRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Reject an outward letter draft with reviewer feedback.
    """
    letter = LetterService.reject_letter(
        db=db,
        user=current_user,
        letter_id=id,
        reason=payload.rejection_reason or "Changes requested",
    )
    return LetterService.get_letter_detail(db=db, user=current_user, letter_id=letter.id)


@router.post("/{id}/dispatch", response_model=LetterResponse)
def dispatch_letter(
    id: uuid.UUID,
    payload: LetterDispatchRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Mark an approved outward letter as dispatched, recording dispatch date and delivery method.
    """
    letter = LetterService.dispatch_letter(
        db=db,
        user=current_user,
        letter_id=id,
        delivery_method=payload.delivery_method or DeliveryMethod.HAND_DELIVERY,
        dispatched_date_gc=payload.dispatched_date_gc,
    )
    return LetterService.get_letter_detail(db=db, user=current_user, letter_id=letter.id)


@router.post("/{id}/route", response_model=LetterRoutingResponse)
def route_letter(
    id: uuid.UUID,
    payload: LetterRoutingCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Transfer/forward a letter to another department with chain-of-custody instructions.
    """
    routing = LetterService.route_letter(db=db, user=current_user, letter_id=id, payload=payload)
    detail = LetterService.get_letter_detail(db=db, user=current_user, letter_id=id)
    # Find the created routing in detail.routings
    created = next((r for r in detail.routings if r.id == routing.id), None)
    if not created:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Failed to load created routing")
    return created


@router.patch("/routings/{routing_id}/acknowledge", response_model=LetterRoutingResponse)
def acknowledge_letter_routing(
    routing_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Acknowledge receipt of a routed letter by the destination department officer.
    """
    routing = LetterService.acknowledge_routing(db=db, user=current_user, routing_id=routing_id)
    detail = LetterService.get_letter_detail(db=db, user=current_user, letter_id=routing.letter_id)
    updated = next((r for r in detail.routings if r.id == routing.id), None)
    return updated


@router.patch("/routings/{routing_id}/complete", response_model=LetterRoutingResponse)
def complete_letter_routing(
    routing_id: uuid.UUID,
    payload: LetterRoutingComplete,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Mark a letter routing task as completed with resolution notes.
    """
    routing = LetterService.complete_routing(
        db=db,
        user=current_user,
        routing_id=routing_id,
        response_notes=payload.response_notes,
    )
    detail = LetterService.get_letter_detail(db=db, user=current_user, letter_id=routing.letter_id)
    updated = next((r for r in detail.routings if r.id == routing.id), None)
    return updated


@router.post("/{id}/archive", response_model=LetterResponse)
def archive_letter(
    id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Archive a letter in the registry.
    """
    letter = LetterService.archive_letter(db=db, user=current_user, letter_id=id)
    return LetterService.get_letter_detail(db=db, user=current_user, letter_id=letter.id)


@router.post("/{id}/attachments", response_model=LetterAttachmentResponse, status_code=status.HTTP_201_CREATED)
def attach_drive_file(
    id: uuid.UUID,
    payload: LetterAttachmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Attach a personal or company drive file to an official letter (PRIMARY_SIGNED_PDF, SUPPORTING_DOCUMENT, ANNEX).
    """
    return LetterService.attach_drive_file(
        db=db,
        org_id=current_user.organization_id,
        letter_id=id,
        file_id=payload.file_id,
        attachment_type=payload.attachment_type,
        notes=payload.notes,
        actor=current_user,
    )


@router.post("/{id}/draft-document", response_model=LetterAttachmentResponse, status_code=status.HTTP_201_CREATED)
def draft_letter_word_document(
    id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Generate an official pre-formatted .docx template for a letter, store it in Company Drive,
    attach it to the letter, and return the attachment ready for Euro-Office editing.
    """
    return LetterService.draft_word_document(db=db, user=current_user, letter_id=id)


@router.get("/{id}/attachments", response_model=List[LetterAttachmentResponse])
def list_letter_attachments(
    id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    List all drive documents attached to an official letter.
    """
    return LetterService.list_attachments(
        db=db,
        org_id=current_user.organization_id,
        letter_id=id,
        actor=current_user,
    )


@router.delete("/{id}/attachments/{attachment_id}", status_code=status.HTTP_200_OK)
def delete_letter_attachment(
    id: uuid.UUID,
    attachment_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Remove an attached document from an official letter.
    """
    LetterService.delete_attachment(
        db=db,
        org_id=current_user.organization_id,
        letter_id=id,
        attachment_id=attachment_id,
        actor=current_user,
    )
    return {"message": "Attachment removed successfully"}
