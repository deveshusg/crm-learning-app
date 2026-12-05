# Card backlog

The daily update works through **Walkthroughs** first (one notebook per run), then adds 2 steps to an **Expert track**, then takes loose topics. Delete each line once done. Anyone can add lines anywhere.

## Walkthroughs (deveshusg/CRM_Portfolio, in order)
- notebooks/1_data/02_eda.ipynb
- notebooks/2_portfolio_analysis/01_vintage.ipynb
- notebooks/2_portfolio_analysis/02_roll_rates.ipynb
- notebooks/3_model_development/01_origination_scorecard.ipynb
- notebooks/3_model_development/02_pd_12m.ipynb
- notebooks/3_model_development/03_pd_lifetime.ipynb
- notebooks/3_model_development/04_scenarios.ipynb
- notebooks/3_model_development/05_lgd.ipynb
- notebooks/3_model_development/06_ead.ipynb
- notebooks/4_ifrs9_ecl/01_staging.ipynb
- notebooks/4_ifrs9_ecl/02_ecl.ipynb
- notebooks/5_model_validation/01_scope_and_data.ipynb … 09_findings_and_rating.ipynb (one series per notebook)
- notebooks/6_monitoring/01_monitoring.ipynb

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
