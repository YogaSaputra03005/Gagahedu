const AUTH_TOKEN_KEY = 'gagahedu-token';

export function getAuthToken() {
    try {
        return localStorage.getItem(AUTH_TOKEN_KEY) || '';
    } catch {
        return '';
    }
}

export function setAuthToken(token) {
    try {
        if (token) {
            localStorage.setItem(AUTH_TOKEN_KEY, token);
        } else {
            localStorage.removeItem(AUTH_TOKEN_KEY);
        }
    } catch {
        // ignore storage errors
    }
}

export function setCsrfToken() {
    // Sanctum bearer token auth is used across GagahEdu + LinguaPlay.
}

export class ApiError extends Error {
    constructor(message, status, payload = {}) {
        super(message);
        this.status = status;
        this.payload = payload;
    }
}

async function request(path, { method = 'GET', body = null } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18000);
    const token = getAuthToken();

    let response;
    try {
        response = await fetch(`/api/linguaplay${path}`, {
            method,
            headers: {
                Accept: 'application/json',
                ...(body ? { 'Content-Type': 'application/json' } : {}),
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            ...(body ? { body: JSON.stringify(body) } : {}),
            signal: controller.signal,
        });
    } catch {
        throw new ApiError('Tidak dapat terhubung ke server GagahEdu / LinguaPlay.', 0);
    } finally {
        clearTimeout(timer);
    }

    let data = {};
    try {
        data = await response.json();
    } catch {
        data = {};
    }

    if (!response.ok) {
        if (response.status === 401 && path !== '/login') {
            setAuthToken('');
        }
        let message = data.message || data.pesan || 'Terjadi kesalahan pada server.';
        if (data.errors) {
            const firstField = Object.values(data.errors)[0];
            if (Array.isArray(firstField) && firstField[0]) {
                message = firstField[0];
            }
        }
        throw new ApiError(message, response.status, data);
    }

    return data;
}

const TEMPLATE_CACHE_KEY = 'linguaplay-template-bank-v1';

export async function fetchTemplateBank() {
    try {
        const res = await request('/template/bank');
        if (res && Array.isArray(res.units)) {
            try {
                localStorage.setItem(TEMPLATE_CACHE_KEY, JSON.stringify(res.units));
            } catch {
                // ignore storage quota errors
            }
            return res.units;
        }
    } catch {
        try {
            const cached = localStorage.getItem(TEMPLATE_CACHE_KEY);
            if (cached) {
                return JSON.parse(cached);
            }
        } catch {
            // ignore parse errors
        }
    }
    return [];
}

export const apiMe = () => request('/me');

export const apiLogin = async (email, password) => {
    const res = await request('/login', { method: 'POST', body: { email, password } });
    if (res && res.token) {
        setAuthToken(res.token);
    }
    return res;
};

export const apiLogout = async () => {
    try {
        return await request('/logout', { method: 'POST' });
    } finally {
        setAuthToken('');
    }
};

export const apiUpdateProfile = (name) => request('/account/profile', { method: 'POST', body: { name } });
export const apiUpdatePassword = (body) => request('/account/password', { method: 'POST', body });

export const apiCheckClassroom = (code) => request(`/classrooms/${encodeURIComponent(code)}`);
export const apiStoreSession = (body) => request('/sessions', { method: 'POST', body });

export const apiAdminSchools = () => request('/admin/schools');
export const apiAdminCreateSchool = (body) => request('/admin/schools', { method: 'POST', body });
export const apiAdminUpdateSchool = (id, body) => request(`/admin/schools/${id}`, { method: 'PUT', body });
export const apiAdminResetSchoolPassword = (id) => request(`/admin/schools/${id}/reset-password`, { method: 'POST' });
export const apiAdminDeleteSchool = (id) => request(`/admin/schools/${id}`, { method: 'DELETE' });

export const apiSchoolOverview = () => request('/school/overview');
export const apiSchoolCreateTeacher = (body) => request('/school/teachers', { method: 'POST', body });
export const apiSchoolResetTeacherPassword = (id) => request(`/school/teachers/${id}/reset-password`, { method: 'POST' });
export const apiSchoolDeleteTeacher = (id) => request(`/school/teachers/${id}`, { method: 'DELETE' });

export const apiTeacherDashboard = () => request('/teacher/dashboard');
export const apiTeacherCreateClassroom = (body) => request('/teacher/classrooms', { method: 'POST', body });
export const apiTeacherUpdateClassroom = (id, body) => request(`/teacher/classrooms/${id}`, { method: 'PUT', body });
export const apiTeacherRegenerateCode = (id) => request(`/teacher/classrooms/${id}/regenerate-code`, { method: 'POST' });
export const apiTeacherPromoteClassroom = (id) => request(`/teacher/classrooms/${id}/promote`, { method: 'POST' });
export const apiTeacherDeleteClassroom = (id) => request(`/teacher/classrooms/${id}`, { method: 'DELETE' });

export const apiTeacherCopyTemplate = (grade = null) =>
    request('/teacher/units/copy-template', { method: 'POST', body: { grade } });
export const apiTeacherSchoolUnits = () => request('/teacher/school-units');
export const apiTeacherCopySchoolUnit = (id) => request(`/teacher/school-units/${id}/copy`, { method: 'POST' });
export const apiTeacherCreateUnit = (body) => request('/teacher/units', { method: 'POST', body });
export const apiTeacherUpdateUnit = (id, body) => request(`/teacher/units/${id}`, { method: 'PUT', body });
export const apiTeacherDuplicateUnit = (id) => request(`/teacher/units/${id}/duplicate`, { method: 'POST' });
export const apiTeacherDeleteUnit = (id) => request(`/teacher/units/${id}`, { method: 'DELETE' });

export const apiTeacherCreateMaterial = (unitId, body) =>
    request(`/teacher/units/${unitId}/materials`, { method: 'POST', body });
export const apiTeacherDeleteMaterial = (id) => request(`/teacher/materials/${id}`, { method: 'DELETE' });

export const apiTeacherCreateQuestion = (unitId, body) =>
    request(`/teacher/units/${unitId}/questions`, { method: 'POST', body });
export const apiTeacherUpdateQuestion = (id, body) =>
    request(`/teacher/questions/${id}`, { method: 'PUT', body });
export const apiTeacherDeleteQuestion = (id) => request(`/teacher/questions/${id}`, { method: 'DELETE' });

export const apiTeacherStudents = (classroomId) => request(`/teacher/classrooms/${classroomId}/students`);
export const apiTeacherAddStudents = (classroomId, namesText) =>
    request(`/teacher/classrooms/${classroomId}/students`, { method: 'POST', body: { names_text: namesText } });
export const apiTeacherReorderStudentsRoll = (classroomId) =>
    request(`/teacher/classrooms/${classroomId}/students/reorder-roll`, { method: 'POST' });
export const apiTeacherUpdateStudent = (id, body) => request(`/teacher/students/${id}`, { method: 'PUT', body });
export const apiTeacherDeleteStudent = (id) => request(`/teacher/students/${id}`, { method: 'DELETE' });

export const apiTeacherCreateParent = (studentId, body) =>
    request(`/teacher/students/${studentId}/parent`, { method: 'POST', body });
export const apiTeacherBulkParents = (classroomId) =>
    request(`/teacher/classrooms/${classroomId}/parents-bulk`, { method: 'POST' });
export const apiTeacherResetParentPassword = (studentId) =>
    request(`/teacher/students/${studentId}/parent/reset-password`, { method: 'POST' });
export const apiTeacherDeleteParent = (studentId) =>
    request(`/teacher/students/${studentId}/parent`, { method: 'DELETE' });

export const apiTeacherReassignSession = (id, studentId) =>
    request(`/teacher/sessions/${id}/reassign`, { method: 'PUT', body: { student_id: studentId } });
export const apiTeacherDeleteSession = (id) => request(`/teacher/sessions/${id}`, { method: 'DELETE' });

export const apiTeacherAttendances = (classroomId, date = '', month = '') => {
    const params = new URLSearchParams();
    if (date) {
        params.set('date', date);
    }
    if (month) {
        params.set('month', month);
    }
    const qs = params.toString();
    return request(`/teacher/classrooms/${classroomId}/attendances${qs ? `?${qs}` : ''}`);
};
export const apiTeacherSaveAttendances = (classroomId, body) =>
    request(`/teacher/classrooms/${classroomId}/attendances`, { method: 'POST', body });

export const apiTeacherBackupExport = () => request('/teacher/backup');
export const apiTeacherBackupRestore = (body) => request('/teacher/backup/restore', { method: 'POST', body });

export const apiParentSummary = () => request('/parent/summary');
