const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const IMAGE_OR_PDF_TYPES = ["application/pdf", "image/jpeg", "image/png"];

const REQUIRED_DOCUMENTS = [
    { field: "id_front", label: "Government ID (front)", types: IMAGE_TYPES },
    { field: "id_back", label: "Government ID (back)", types: IMAGE_TYPES },
    { field: "id_selfie", label: "Selfie holding the government ID", types: IMAGE_TYPES },
    { field: "business_permit", label: "Business permit", types: IMAGE_OR_PDF_TYPES }
];

const SUPPORTING_FIELD = "supporting_documents";
const MAX_SUPPORTING_DOCUMENTS = 2;

const REQUIRED_DOCUMENT_KEYS = REQUIRED_DOCUMENTS.map((document) => document.field);

const SUPPORTING_KEYS = Array.from(
    { length: MAX_SUPPORTING_DOCUMENTS },
    (_, index) => `supporting_${index + 1}`
);

const ID_TYPES = [
    "Passport",
    "Driver's License",
    "National ID",
    "Voter's ID",
    "Other government-issued ID"
];

const getAcceptedTypes = (fieldName) => {
    if (fieldName === SUPPORTING_FIELD) {
        return IMAGE_OR_PDF_TYPES;
    }

    return REQUIRED_DOCUMENTS.find((document) => document.field === fieldName)?.types;
};

const hasValidFileSignature = (file) => {
    const buffer = file?.buffer;

    if (!Buffer.isBuffer(buffer)) {
        return false;
    }

    switch (file.mimetype) {
        case "application/pdf":
            return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
        case "image/jpeg":
            return buffer.length > 3 &&
                buffer[0] === 0xff &&
                buffer[1] === 0xd8 &&
                buffer[2] === 0xff;
        case "image/png":
            return buffer.subarray(0, 8).equals(
                Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
            );
        case "image/webp":
            return buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
                buffer.subarray(8, 12).toString("ascii") === "WEBP";
        default:
            return false;
    }
};

// Flattens multer's req.files into [{ key, label, file }] and lists missing required documents.
const collectSubmittedDocuments = (files = {}) => {
    const documents = [];
    const missing = [];

    for (const { field, label } of REQUIRED_DOCUMENTS) {
        const file = files[field]?.[0];

        if (file) {
            documents.push({ key: field, label, file });
        } else {
            missing.push(label);
        }
    }

    (files[SUPPORTING_FIELD] || [])
        .slice(0, MAX_SUPPORTING_DOCUMENTS)
        .forEach((file, index) => {
            documents.push({
                key: SUPPORTING_KEYS[index],
                label: `Supporting document ${index + 1}`,
                file
            });
        });

    return { documents, missing };
};

const getDocumentLabel = (key) => {
    const required = REQUIRED_DOCUMENTS.find((document) => document.field === key);

    if (required) {
        return required.label;
    }

    const supportingIndex = SUPPORTING_KEYS.indexOf(key);

    return supportingIndex >= 0
        ? `Supporting document ${supportingIndex + 1}`
        : key;
};

const REQUIRED_KEYS_SQL = REQUIRED_DOCUMENT_KEYS
    .map((key) => `'${key}'`)
    .join(", ");

// SQL boolean: the request has every required document, or the legacy proof + photo pair.
const hasVerificationDocumentsSql = (requestAlias) => `COALESCE(
    (
        SELECT COUNT(*)
        FROM owner_verification_documents verification_documents
        WHERE verification_documents.request_id = ${requestAlias}.id
          AND verification_documents.doc_key IN (${REQUIRED_KEYS_SQL})
    ) = ${REQUIRED_DOCUMENT_KEYS.length}
    OR (
        ${requestAlias}.proof_document_name IS NOT NULL
        AND ${requestAlias}.owner_photo_name IS NOT NULL
    ),
    0
)`;

module.exports = {
    REQUIRED_DOCUMENTS,
    REQUIRED_DOCUMENT_KEYS,
    SUPPORTING_FIELD,
    SUPPORTING_KEYS,
    MAX_SUPPORTING_DOCUMENTS,
    ID_TYPES,
    getAcceptedTypes,
    hasValidFileSignature,
    collectSubmittedDocuments,
    getDocumentLabel,
    hasVerificationDocumentsSql
};
