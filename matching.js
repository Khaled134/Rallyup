// Structured matching between a job's criteria and an applicant profile. Returns score 0–100 and reasons.
const { q } = require('./db');

function applicantFacts(userId) {
  const prof = q.get('SELECT * FROM applicant_profiles WHERE user_id=?', userId) || {};
  const majors = q.all('SELECT major_id FROM applicant_qualifications WHERE user_id=?', userId).map(r => r.major_id);
  const levels = q.all('SELECT level_id FROM applicant_qualifications WHERE user_id=?', userId).map(r => r.level_id);
  const fields = q.all('SELECT experience_field_id FROM applicant_experience WHERE user_id=?', userId).map(r => r.experience_field_id);
  const titles = q.all('SELECT job_title_id FROM applicant_experience WHERE user_id=?', userId).map(r => r.job_title_id);
  const interests = q.all('SELECT kind, master_id FROM applicant_interests WHERE user_id=?', userId);
  const skills = q.all('SELECT skill FROM applicant_skills WHERE user_id=?', userId).map(r => r.skill.toLowerCase());
  return { prof, majors, levels, fields, titles, interests, skills };
}

const LEVEL_RANK = { 'High School': 1, 'Diploma': 2, "Bachelor's": 3, "Master's": 4, 'Doctorate': 5, 'Professional Certificate': 2 };

function scoreJob(job, facts) {
  const reasons = [], missing = [];
  let score = 0;
  const jobMajors = q.all('SELECT master_id FROM job_majors WHERE job_id=?', job.id).map(r => r.master_id);
  const jobFields = q.all('SELECT master_id FROM job_experience_fields WHERE job_id=?', job.id).map(r => r.master_id);

  if (jobMajors.length) {
    if (jobMajors.some(m => facts.majors.includes(m))) { score += 25; reasons.push('Your major matches'); }
    else if (jobMajors.some(m => facts.interests.some(i => i.kind === 'major' && i.master_id === m))) { score += 15; reasons.push('Matches a field you are interested in'); }
    else missing.push('Major differs from the required field');
  } else score += 10;

  if (jobFields.length) {
    if (jobFields.some(f => facts.fields.includes(f))) { score += 25; reasons.push('Your experience field matches'); }
    else missing.push('Experience field not on your profile');
  } else score += 10;

  if (job.job_title_id) {
    if (facts.titles.includes(job.job_title_id) || facts.interests.some(i => i.kind === 'job_title' && i.master_id === job.job_title_id)) { score += 20; reasons.push('Job title matches your experience or interests'); }
  } else score += 10;

  if (job.qualification_level_id) {
    const need = q.get('SELECT value_en FROM master_data WHERE id=?', job.qualification_level_id)?.value_en;
    const have = facts.levels.map(id => q.get('SELECT value_en FROM master_data WHERE id=?', id)?.value_en);
    const ok = have.some(h => (LEVEL_RANK[h] || 0) >= (LEVEL_RANK[need] || 0));
    if (ok) { score += 15; reasons.push('Qualification level meets the requirement'); } else missing.push(`Requires ${need}`);
  } else score += 10;

  if (job.skills) {
    const need = job.skills.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    const hit = need.filter(s => facts.skills.some(k => k.includes(s) || s.includes(k)));
    if (hit.length) { score += Math.min(15, hit.length * 5); reasons.push(`${hit.length} skill${hit.length > 1 ? 's' : ''} in common`); }
  }
  return { score: Math.min(100, score), reasons, missing };
}

module.exports = { applicantFacts, scoreJob };
