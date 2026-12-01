CREATE FULLTEXT INDEX company_name IF NOT EXISTS FOR (c:Company) ON EACH [c.name] OPTIONS {indexConfig: {`fulltext.analyzer`: 'standard-folding'}}
