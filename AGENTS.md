<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Project skills

- **unslop** lives in `.cursor/skills/unslop` (credit: Damir Sokolovsky, [heydamir/unslop](https://github.com/heydamir/unslop), CC BY 4.0). Use it when asked to unslop, polish, or redesign a screen. Keep Kilap Amethyst tokens and never change business logic. See `.cursor/rules/unslop.mdc`.
- **weekly-report-tim-kilap** lives in `.cursor/skills/weekly-report-tim-kilap`. Use it for weekly reports, laporan/rekap mingguan, or weekly report config. Do not overwrite the `monthly:` block in the shared report-config file.
- **monthly-report-tim-kilap** lives in `.cursor/skills/monthly-report-tim-kilap`. Use it for monthly reports, laporan/rekap bulanan, deck evaluasi bulan, or monthly report config. Do not overwrite the `weekly:` block. Dashboard buttons "Buat Analisis Weekly" and "Buat Analisis Monthly" run these skills instantly as markdown from dashboard numbers. Preset follows the page: Website & CRM (`admin-web-crm`), Marketplace (`marketplace-officer`), Affiliate Shopee/TikTok (`affiliate-officer`), Ads (`performance-marketer`), Live (`lead-host-live`).
