function escapeCsvCell(value) {
  const text = String(value ?? "");
  return `"${text.replaceAll('"', '""')}"`;
}

export function buildApplicationConclusionCsv(rows = []) {
  const header = ["Номер задачи", "Тип задачи", "Дата заключения", "Ответственный", "Итог заключения", "Комментарии", "Выводы", "Файл заключения"];
  const values = rows.map((row) => [
    row.taskNumber,
    row.taskType,
    row.date,
    row.responsible,
    row.outcome,
    row.comments,
    row.conclusions,
    row.attachmentName
  ]);
  return `\uFEFF${[header, ...values].map((row) => row.map(escapeCsvCell).join(";")).join("\r\n")}`;
}
