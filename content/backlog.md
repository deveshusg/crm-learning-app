# Card backlog

The daily update works through **Walkthroughs** first (one notebook per run), then adds 2 steps to an **Expert track**, then takes loose topics. Delete each line once done. Anyone can add lines anywhere.

## Walkthroughs
Notebooks 1.01-4.02 and 6.01 are done (generated from docs/WALKTHROUGH.md). Remaining, one per run, longform cell-by-cell cards (ids pf-5NN-*, in cards/walkthrough.json):
- notebooks/5_model_validation/02_origination_scorecard.ipynb
- notebooks/5_model_validation/03_pd_12m.ipynb
- notebooks/5_model_validation/04_pd_lifetime.ipynb
- notebooks/5_model_validation/05_lgd.ipynb
- notebooks/5_model_validation/06_ead.ipynb
- notebooks/5_model_validation/07_staging_sicr.ipynb
- notebooks/5_model_validation/08_ecl_and_scenarios.ipynb
- notebooks/5_model_validation/09_findings_and_rating.ipynb

## Validation walkthroughs written
Series kept across `tools/walkthrough_to_cards.py` runs (the generator now preserves hand-written "CRM Portfolio" series that have a `path`, and re-points portfolio.json to them). Check after each run:
- pf-501 → notebooks/5_model_validation/01_scope_and_data.ipynb (added 2026-12-06)

## Checkpoint quizzes for CRM Portfolio notebooks
Add 3-4 quiz questions (testing understanding, not recall) for each notebook to content/portfolio_quiz.json as {"pf-101-takeaway": [quiz items], ...}, re-run tools/walkthrough_to_cards.py so they merge in, then remove that notebook from this list.
- pf-101, pf-102, pf-201, pf-202, pf-301, pf-302, pf-303, pf-304, pf-305, pf-306, pf-401, pf-402, pf-601

## Expert tracks to build next (8-12 steps each)
- IFRS 9 ECL, end to end (staging → lifetime PD → LGD/EAD → scenarios → ECL → movement analysis)
- Lifetime PD methods in depth (Markov, survival, vintage-based, macro linkage)
- LGD modelling in depth (workout data, cures, discounting, downturn)
- Model validation in depth (replication, testing, findings, ratings)
- Basel IRB in depth (rating systems, calibration, MoC, RWA)
- RBI ECL implementation for Indian banks (staging, floors, data, governance)

## Loose topics

## Analytics
- Observation point selection and snapshot stacking
- Delinquency cycles and DPD calculation from payment strings
- Prepayment analysis and its effect on lifetime PD
- Collinearity of bureau variables and variable clustering
- Score cut-off strategy: swap-set analysis
- Override analysis (high-side and low-side)
- Characteristic analysis report (CAR) in monitoring

## Modelling
- Behavioural score refresh and score migration matrices
- Cox proportional hazards for lifetime PD
- Vasicek one-factor model and the Z-factor for PIT/TTC conversion
- Downturn LGD: identifying the downturn period
- LGD for unsecured retail: recovery curves
- CCF for credit cards: alternative estimators (CCF, LEQ, EADF)
- SHAP reason codes for adverse action
- Champion-challenger frameworks
- Rating philosophy and grade migration

## Validation
- Hosmer-Lemeshow test and its pitfalls
- Jeffreys test (ECB) worked example
- Bootstrapped Gini confidence intervals
- Benchmarking with bureau scores
- Model inventory and tiering

## Regulations
- NEWS PENDING: RBI 'Guidance on Regulatory Principles for Model Risk Management, 2026' (press release 3 Dec 2026, https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=64113). Not added on 2026-12-06 because the primary text could not be read; add a news item and a regulations card once read.
- IFRS 9 modification and derecognition of forborne loans
- IFRS 9 post-model adjustments (overlays): governance
- Basel CCF changes under Basel 3.1 (unconditionally cancellable commitments)
- Basel 3.1 real estate: LTV buckets and income-producing real estate
- RBI scale-based regulation for NBFCs
- RBI prudential framework for resolution of stressed assets (7 June 2019 circular)
- ECB TRIM and IRB model guidance
- Fed SR 11-7 model risk guidance
- CECL vs IFRS 9 in detail

## Coding
- DuckDB window functions: LAG, LEAD, ROW_NUMBER for loan-month data
- DuckDB PIVOT for transition matrices
- pandas merge_asof for macro joins
- scikit-learn Pipelines and ColumnTransformer
- optbinning for monotonic binning
- statsmodels discrete-time hazard model
- matplotlib: vintage curve with censoring
- Jupyter: running notebooks headless with nbconvert / papermill
- Git basics for notebooks: branches, .gitignore for data, nbstripout
- Virtual environments and requirements.txt
