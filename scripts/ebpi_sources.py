"""Official pravo.gov.ru EBPI & IPS source definitions for the 12 core RF codes."""

CODES_SPEC = [
    {
        "id": "CONSTITUTION", "short_code": "CONSTITUTION", "title": "Конституция РФ",
        "full_title": "Конституция Российской Федерации", "category": "constitutional",
        "clause_kind": "ch",
        "sources": [("ips", "102027595")],
    },
    {
        "id": "GK_RF", "short_code": "GK_RF", "title": "ГК РФ",
        "full_title": "Гражданский кодекс Российской Федерации (части 1–4)", "category": "civil",
        "clause_kind": "p",
        "sources": [
            ("ebpi", "ba747b7c430fdfb9405741d818463a26af1577a680f7a9ab6318cc6f4faa1121"),
            ("ebpi", "c5515b06c932bdfbd67b34f5b856bb8317deaabded3eacae2ebadfd4c6703785"),
            ("ebpi", "4420d99c9eb3a210be9c946b1668b59acfb944f1129f0beaf1bd82d03449122c"),
            ("ebpi", "3edc1b4f0e70ca1c9191422c7c01743f4316210d72f59b4a45581dd70060fb13"),
        ],
    },
    {
        "id": "APK_RF", "short_code": "APK_RF", "title": "АПК РФ",
        "full_title": "Арбитражный процессуальный кодекс Российской Федерации", "category": "procedural",
        "clause_kind": "ch",
        "sources": [("ebpi", "2464a0020ca4de3955dedd4369ba3d1bbbc846a28422a1b7c06ff6098086e8c3")],
    },
    {
        "id": "GPK_RF", "short_code": "GPK_RF", "title": "ГПК РФ",
        "full_title": "Гражданский процессуальный кодекс Российской Федерации", "category": "procedural",
        "clause_kind": "ch",
        "sources": [("ebpi", "34099dcc0eb7647de8e2af5a8ff35414410745ba6b4f742a81842946c1a6670e")],
    },
    {
        "id": "KAS_RF", "short_code": "KAS_RF", "title": "КАС РФ",
        "full_title": "Кодекс административного судопроизводства Российской Федерации", "category": "procedural",
        "clause_kind": "ch",
        "sources": [("ebpi", "301b8e7807e422d78de841e939939cb07d46851f945e2039d13fa8b38623557f")],
    },
    {
        "id": "TK_RF", "short_code": "TK_RF", "title": "ТК РФ",
        "full_title": "Трудовой кодекс Российской Федерации", "category": "labor",
        "clause_kind": "ch",
        "sources": [("ebpi", "03bdee8f44a71247d7ba3342484326dbc3fa292d3caae9f88ada4b1ee38c20d9")],
    },
    {
        "id": "NK_RF", "short_code": "NK_RF", "title": "НК РФ",
        "full_title": "Налоговый кодекс Российской Федерации (части 1–2)", "category": "tax",
        "clause_kind": "p",
        "sources": [
            ("ebpi", "b113c2e08341853ef53a8dad4585b513d96f85e0f3d0d246a25ecf52e40608db"),
            ("ebpi", "6d30a92f830312a1b62d0a002c635c3e667c52e1059a82525dd65cb8e2bbe0a6"),
        ],
    },
    {
        "id": "UK_RF", "short_code": "UK_RF", "title": "УК РФ",
        "full_title": "Уголовный кодекс Российской Федерации", "category": "criminal",
        "clause_kind": "ch",
        "sources": [("ebpi", "f29a592d348b400651a6760273edea9dfcbb75f4d56777c1c5b99233244b404c")],
    },
    {
        "id": "KOAP_RF", "short_code": "KOAP_RF", "title": "КоАП РФ",
        "full_title": "Кодекс Российской Федерации об административных правонарушениях", "category": "admin",
        "clause_kind": "ch",
        "sources": [("ebpi", "6639c6c6580e8aa0bdf84170d25823669dfb6a4144b03da245ef4889f24765c0")],
    },
    {
        "id": "SK_RF", "short_code": "SK_RF", "title": "СК РФ",
        "full_title": "Семейный кодекс Российской Федерации", "category": "family",
        "clause_kind": "p",
        "sources": [("ebpi", "67c8f9935a6c27bd4075a7e8c1965e7acabbdf019e8dcf764d9203a17ddfcf67")],
    },
    {
        "id": "ZHK_RF", "short_code": "ZHK_RF", "title": "ЖК РФ",
        "full_title": "Жилищный кодекс Российской Федерации", "category": "housing",
        "clause_kind": "ch",
        "sources": [("ebpi", "8b4a1920bd1b392ecc9684dc74ddebb02da5af465df06bc4a7ff8c2baf3915ce")],
    },
    {
        "id": "ZOZPP", "short_code": "ZOZPP", "title": "ЗоЗПП",
        "full_title": "Закон РФ от 07.02.1992 № 2300-1 «О защите прав потребителей»", "category": "consumer",
        "clause_kind": "p",
        "sources": [("ips", "102014512")],
    },
]
