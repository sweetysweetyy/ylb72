export type LinkTarget = { table: string; name: string; labelField: string; path: string; fields: string[] };
export type LinkApp = { slug: string; name: string; path: string; targets: LinkTarget[] };

export const linkApps: LinkApp[] = [
  {
    "slug": "smartteams",
    "name": "Smart Teams",
    "path": "/smartteams",
    "targets": [
      {
        "table": "st_tasks",
        "name": "Tâches",
        "labelField": "title",
        "path": "/smartteams",
        "fields": [
          "id",
          "title"
        ]
      },
      {
        "table": "st_missions",
        "name": "Missions",
        "labelField": "id",
        "path": "/smartteams",
        "fields": [
          "id"
        ]
      },
      {
        "table": "st_routines",
        "name": "Routines",
        "labelField": "title",
        "path": "/smartteams",
        "fields": [
          "id",
          "title"
        ]
      }
    ]
  },
  {
    "slug": "memotrack",
    "name": "MemoTrack",
    "path": "/memotrack",
    "targets": [
      {
        "table": "calendsky_meetings",
        "name": "Réunions",
        "labelField": "title",
        "path": "/memo/{id}",
        "fields": [
          "id",
          "title"
        ]
      }
    ]
  },
  {
    "slug": "angelo",
    "name": "ANGELO Billing",
    "path": "/angelo/tableau-de-bord",
    "targets": [
      {
        "table": "angelo_invoices_cache",
        "name": "Factures",
        "labelField": "name",
        "path": "/angelo/tableau-de-bord",
        "fields": [
          "id",
          "name"
        ]
      }
    ]
  },
  {
    "slug": "ocktavus",
    "name": "OCKTAVUS",
    "path": "/ocktavus",
    "targets": [
      {
        "table": "ocktavus_chat_threads",
        "name": "Conversations",
        "labelField": "title",
        "path": "/ocktavus/chat/{id}",
        "fields": [
          "id",
          "title"
        ]
      }
    ]
  },
  {
    "slug": "mymackenzy",
    "name": "MyMackenzy",
    "path": "/mm/cockpit",
    "targets": [
      {
        "table": "mm_automations",
        "name": "Automatisations",
        "labelField": "name",
        "path": "/mm/automations/{id}",
        "fields": [
          "id",
          "name"
        ]
      }
    ]
  },
  {
    "slug": "tep",
    "name": "TEP",
    "path": "/tep",
    "targets": [
      {
        "table": "tep_projects",
        "name": "Projets",
        "labelField": "title",
        "path": "/tep/projets/{id}",
        "fields": [
          "id",
          "title"
        ]
      },
      {
        "table": "tep_tasks",
        "name": "Tâches",
        "labelField": "title",
        "path": "/tep",
        "fields": [
          "id",
          "title"
        ]
      },
      {
        "table": "tep_missions",
        "name": "Missions",
        "labelField": "id",
        "path": "/tep",
        "fields": [
          "id"
        ]
      }
    ]
  },
  {
    "slug": "skydoc",
    "name": "SkyDoc",
    "path": "/skydoc/dashboard",
    "targets": [
      {
        "table": "skydoc_documents",
        "name": "Documents",
        "labelField": "title",
        "path": "/skydoc/doc/{id}",
        "fields": [
          "id",
          "title"
        ]
      }
    ]
  },
  {
    "slug": "skytab",
    "name": "SkyTab",
    "path": "/skytab/dashboard",
    "targets": [
      {
        "table": "skytab_sheets",
        "name": "Tableurs",
        "labelField": "name",
        "path": "/skytab/projet/{id}",
        "fields": [
          "id",
          "name"
        ]
      }
    ]
  },
  {
    "slug": "skycloud",
    "name": "SkyCloud",
    "path": "/sky/cloud",
    "targets": [
      {
        "table": "skycloud_files",
        "name": "Fichiers",
        "labelField": "name",
        "path": "/sky/cloud",
        "fields": [
          "id",
          "name"
        ]
      }
    ]
  },
  {
    "slug": "calendsky",
    "name": "Calendsky",
    "path": "/calendsky/planning",
    "targets": [
      {
        "table": "calendsky_appointments",
        "name": "Rendez-vous",
        "labelField": "title",
        "path": "/calendsky/planning",
        "fields": [
          "id",
          "title"
        ]
      },
      {
        "table": "calendsky_meetings",
        "name": "Réunions",
        "labelField": "title",
        "path": "/memo/{id}",
        "fields": [
          "id",
          "title"
        ]
      }
    ]
  },
  {
    "slug": "sendy",
    "name": "Sendy Mail",
    "path": "/sendy",
    "targets": [
      {
        "table": "sendy_email_threads",
        "name": "Conversations",
        "labelField": "subject",
        "path": "/sendy",
        "fields": [
          "id",
          "subject"
        ]
      }
    ]
  },
  {
    "slug": "skytask",
    "name": "SKY Task",
    "path": "/skytask",
    "targets": [
      {
        "table": "skytask_tasks",
        "name": "Tâches",
        "labelField": "title",
        "path": "/skytask",
        "fields": [
          "id",
          "title"
        ]
      },
      {
        "table": "skytask_notes",
        "name": "Notes",
        "labelField": "title",
        "path": "/skytask",
        "fields": [
          "id",
          "title"
        ]
      }
    ]
  },
  {
    "slug": "crm",
    "name": "Nova CRM",
    "path": "/crm/dashboard",
    "targets": [
      {
        "table": "crm_opportunities",
        "name": "Opportunités",
        "labelField": "name",
        "path": "/crm/opportunities/{id}",
        "fields": [
          "id",
          "name"
        ]
      },
      {
        "table": "crm_activities",
        "name": "Activités",
        "labelField": "title",
        "path": "/crm/dashboard",
        "fields": [
          "id",
          "title"
        ]
      }
    ]
  },
  {
    "slug": "noject",
    "name": "Noject",
    "path": "/noject/dashboard",
    "targets": [
      {
        "table": "noject_projects",
        "name": "Projets",
        "labelField": "name",
        "path": "/noject/projects/{id}",
        "fields": [
          "id",
          "name"
        ]
      },
      {
        "table": "noject_tasks",
        "name": "Tâches",
        "labelField": "title",
        "path": "/noject/projects/{project_id}",
        "fields": [
          "id",
          "title",
          "project_id"
        ]
      },
      {
        "table": "noject_calendar_events",
        "name": "Rendez-vous",
        "labelField": "title",
        "path": "/noject/projects/{project_id}",
        "fields": [
          "id",
          "title",
          "project_id"
        ]
      },
      {
        "table": "noject_project_files",
        "name": "Fichiers",
        "labelField": "name",
        "path": "/noject/projects/{project_id}",
        "fields": [
          "id",
          "name",
          "project_id"
        ]
      }
    ]
  },
  {
    "slug": "planning",
    "name": "Planning",
    "path": "/planning",
    "targets": [
      {
        "table": "pa_planning_items",
        "name": "Éléments",
        "labelField": "title",
        "path": "/planning",
        "fields": [
          "id",
          "title"
        ]
      }
    ]
  },
  {
    "slug": "skyvente",
    "name": "SkyVente",
    "path": "/skyvente",
    "targets": [
      {
        "table": "sv_documents",
        "name": "Documents",
        "labelField": "title",
        "path": "/skyvente/documents/{id}",
        "fields": [
          "id",
          "title"
        ]
      }
    ]
  },
  {
    "slug": "skyachat",
    "name": "SkyAchat",
    "path": "/skyachat/dashboard",
    "targets": [
      {
        "table": "sa_documents",
        "name": "Documents",
        "labelField": "title",
        "path": "/skyachat/documents/{id}",
        "fields": [
          "id",
          "title"
        ]
      }
    ]
  },
  {
    "slug": "skyfacturation",
    "name": "Sky Facturation",
    "path": "/skyfacturation",
    "targets": [
      {
        "table": "sf_transmissions",
        "name": "Transmissions",
        "labelField": "id",
        "path": "/skyfacturation/{id}",
        "fields": [
          "id"
        ]
      }
    ]
  },
  {
    "slug": "skycomptable",
    "name": "SkyComptable",
    "path": "/skycomptable/dashboard",
    "targets": [
      {
        "table": "skc_invoice_documents",
        "name": "Factures",
        "labelField": "id",
        "path": "/skycomptable/dashboard",
        "fields": [
          "id"
        ]
      },
      {
        "table": "skc_accounting_entries",
        "name": "Écritures",
        "labelField": "reference",
        "path": "/skycomptable/dashboard",
        "fields": [
          "id",
          "reference"
        ]
      }
    ]
  },
  {
    "slug": "dyap",
    "name": "Dyap",
    "path": "/dyap/dashboard",
    "targets": [
      {
        "table": "dyap_presentations",
        "name": "Présentations",
        "labelField": "title",
        "path": "/dyap/dashboard",
        "fields": [
          "id",
          "title"
        ]
      }
    ]
  },
  {
    "slug": "cml",
    "name": "Holo CM",
    "path": "/cml/dashboard",
    "targets": [
      {
        "table": "cml_posts",
        "name": "Publications",
        "labelField": "title",
        "path": "/cml/dashboard",
        "fields": [
          "id",
          "title"
        ]
      },
      {
        "table": "cml_plans",
        "name": "Plans",
        "labelField": "name",
        "path": "/cml/dashboard",
        "fields": [
          "id",
          "name"
        ]
      }
    ]
  },
  {
    "slug": "nexusjob",
    "name": "NexusJob",
    "path": "/nexusjob/dashboard",
    "targets": [
      {
        "table": "nxj_offers",
        "name": "Offres",
        "labelField": "title",
        "path": "/nexusjob/dashboard",
        "fields": [
          "id",
          "title"
        ]
      }
    ]
  },
  {
    "slug": "feeloo",
    "name": "Feeloo",
    "path": "/feeloo",
    "targets": [
      {
        "table": "fl_candidates",
        "name": "Candidats",
        "labelField": "full_name",
        "path": "/feeloo/candidates/{id}",
        "fields": [
          "id",
          "full_name"
        ]
      },
      {
        "table": "fl_jobs",
        "name": "Postes",
        "labelField": "title",
        "path": "/feeloo/jobs/{id}",
        "fields": [
          "id",
          "title"
        ]
      }
    ]
  },
  {
    "slug": "businessplan",
    "name": "Business Plan",
    "path": "/businessplan",
    "targets": [
      {
        "table": "bp_plans",
        "name": "Plans",
        "labelField": "title",
        "path": "/businessplan/plan/{id}",
        "fields": [
          "id",
          "title"
        ]
      }
    ]
  },
  {
    "slug": "financierplan",
    "name": "FinancierPlan",
    "path": "/financierplan/dashboard",
    "targets": [
      {
        "table": "fp_projects",
        "name": "Projets",
        "labelField": "name",
        "path": "/financierplan/projet/{id}",
        "fields": [
          "id",
          "name"
        ]
      }
    ]
  },
  {
    "slug": "prospect",
    "name": "Prospect Engine",
    "path": "/prospect",
    "targets": [
      {
        "table": "pe_companies",
        "name": "Entreprises",
        "labelField": "name",
        "path": "/prospect/companies/{id}",
        "fields": [
          "id",
          "name"
        ]
      }
    ]
  },
  {
    "slug": "pascal",
    "name": "Pascal",
    "path": "/pascal",
    "targets": [
      {
        "table": "psc_prospects",
        "name": "Prospects",
        "labelField": "full_name",
        "path": "/pascal",
        "fields": [
          "id",
          "full_name"
        ]
      }
    ]
  },
  {
    "slug": "immo",
    "name": "AtelierImmo",
    "path": "/immo",
    "targets": [
      {
        "table": "immo_properties",
        "name": "Biens",
        "labelField": "title",
        "path": "/immo",
        "fields": [
          "id",
          "title"
        ]
      }
    ]
  },
  {
    "slug": "chytect",
    "name": "Chytect",
    "path": "/chytect",
    "targets": [
      {
        "table": "chyt_projects",
        "name": "Projets",
        "labelField": "name",
        "path": "/chytect",
        "fields": [
          "id",
          "name"
        ]
      }
    ]
  },
  {
    "slug": "coussel",
    "name": "Coussel",
    "path": "/coussel/dashboard",
    "targets": [
      {
        "table": "csl_carousels",
        "name": "Carrousels",
        "labelField": "title",
        "path": "/coussel/carrousel/{id}",
        "fields": [
          "id",
          "title"
        ]
      }
    ]
  },
  {
    "slug": "queueflow",
    "name": "Queue Flow",
    "path": "/queueflow/dashboard",
    "targets": [
      {
        "table": "qf_queues",
        "name": "Files d’attente",
        "labelField": "name",
        "path": "/queueflow/dashboard",
        "fields": [
          "id",
          "name"
        ]
      },
      {
        "table": "qf_queue_entries",
        "name": "Passages",
        "labelField": "full_name",
        "path": "/queueflow/dashboard",
        "fields": [
          "id",
          "full_name"
        ]
      }
    ]
  },
  {
    "slug": "etudedemarche",
    "name": "Étude de marché",
    "path": "/etudedemarche",
    "targets": [
      {
        "table": "edm_studies",
        "name": "Études",
        "labelField": "title",
        "path": "/etudedemarche/studies/{id}",
        "fields": [
          "id",
          "title"
        ]
      }
    ]
  },
  {
    "slug": "studioproduit",
    "name": "Studio Produit",
    "path": "/studioproduit/dashboard",
    "targets": [
      {
        "table": "sp_shoots",
        "name": "Séances",
        "labelField": "id",
        "path": "/studioproduit/{id}",
        "fields": [
          "id"
        ]
      }
    ]
  },
  {
    "slug": "pageweaver",
    "name": "Page Weaver",
    "path": "/pageweaver/dashboard",
    "targets": [
      {
        "table": "pw_projects",
        "name": "Projets",
        "labelField": "name",
        "path": "/pageweaver/project/{id}",
        "fields": [
          "id",
          "name"
        ]
      }
    ]
  },
  {
    "slug": "pulse",
    "name": "Pulse",
    "path": "/pulse",
    "targets": []
  },
  {
    "slug": "ecoflux",
    "name": "Ecoflux",
    "path": "/ecoflux/dashboard",
    "targets": [
      {
        "table": "eco_processes",
        "name": "Processus",
        "labelField": "title",
        "path": "/ecoflux/process/{id}",
        "fields": [
          "id",
          "title"
        ]
      }
    ]
  },
  {
    "slug": "facturodoo",
    "name": "FacturOdoo",
    "path": "/facturodoo",
    "targets": [
      {
        "table": "fo_invoices",
        "name": "Factures",
        "labelField": "file_name",
        "path": "/facturodoo/factures/{id}",
        "fields": [
          "id",
          "file_name"
        ]
      }
    ]
  },
  {
    "slug": "odooweb",
    "name": "Odoo Site Studio",
    "path": "/odooweb/dashboard",
    "targets": [
      {
        "table": "ow_site_projects",
        "name": "Sites",
        "labelField": "name",
        "path": "/odooweb/dashboard",
        "fields": [
          "id",
          "name"
        ]
      }
    ]
  },
  {
    "slug": "caisse",
    "name": "Caisse Vocale",
    "path": "/caisse/dashboard",
    "targets": [
      {
        "table": "cv_sales",
        "name": "Ventes",
        "labelField": "customer_name",
        "path": "/caisse/dashboard",
        "fields": [
          "id",
          "customer_name"
        ]
      }
    ]
  },
  {
    "slug": "pulsesupport",
    "name": "PulseSupport",
    "path": "/pulsesupport/dashboard",
    "targets": [
      {
        "table": "pst_calls",
        "name": "Appels",
        "labelField": "customer_name",
        "path": "/pulsesupport/dashboard",
        "fields": [
          "id",
          "customer_name"
        ]
      }
    ]
  },
  {
    "slug": "kooky",
    "name": "KOOKY",
    "path": "/kooky/dashboard",
    "targets": [
      {
        "table": "ky_leads",
        "name": "Prospects",
        "labelField": "company_name",
        "path": "/kooky/dashboard",
        "fields": [
          "id",
          "company_name"
        ]
      }
    ]
  },
  {
    "slug": "agentwebsky",
    "name": "Agent Web IA",
    "path": "/agentwebsky/dashboard",
    "targets": [
      {
        "table": "aws_sites",
        "name": "Sites",
        "labelField": "name",
        "path": "/agentwebsky/dashboard",
        "fields": [
          "id",
          "name"
        ]
      },
      {
        "table": "aws_tasks",
        "name": "Tâches",
        "labelField": "goal",
        "path": "/agentwebsky/dashboard",
        "fields": [
          "id",
          "goal"
        ]
      }
    ]
  }
];

export function resolveLinkTarget(slug: string, table: string) {
  const app = linkApps.find((item) => item.slug === slug);
  const target = app?.targets.find((item) => item.table === table);
  if (!app || !target) throw new Error("Élément non pris en charge.");
  return { app, target };
}

export function targetHref(target: LinkTarget, row: Record<string, unknown>): string {
  return target.path.replace(/\{(\w+)\}/g, (_match, key: string) => {
    const value = row[key];
    if (typeof value !== "string" || !value) throw new Error("Destination introuvable.");
    return encodeURIComponent(value);
  });
}
