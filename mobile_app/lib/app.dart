import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import 'app_routes.dart';
import 'core/constants/app_strings.dart';
import 'core/providers/locale_provider.dart';
import 'core/theme/app_theme.dart';
import 'features/applications/data/datasources/application_remote_data_source.dart';
import 'features/applications/data/repositories/application_repository_impl.dart';
import 'features/applications/presentation/providers/candidate_applications_provider.dart';
import 'features/assessments/data/datasources/assessments_remote_data_source.dart';
import 'features/assessments/data/repositories/assessments_hub_repository_impl.dart';
import 'features/assessments/presentation/providers/assessments_hub_provider.dart';
import 'features/auth/data/repositories/auth_repository_impl.dart';
import 'features/auth/presentation/providers/auth_provider.dart';
import 'features/career_site/data/datasources/career_page_remote_data_source.dart';
import 'features/career_site/data/repositories/career_page_repository_impl.dart';
import 'features/career_site/presentation/providers/career_page_provider.dart';
import 'features/community/presentation/providers/community_provider.dart';
import 'features/exams/data/datasources/exam_remote_data_source.dart';
import 'features/exams/data/repositories/exam_repository_impl.dart';
import 'features/exams/presentation/providers/candidate_exams_provider.dart';
import 'features/interviews/data/datasources/interview_remote_data_source.dart';
import 'features/interviews/data/repositories/interview_repository_impl.dart';
import 'features/interviews/presentation/providers/candidate_interviews_provider.dart';
import 'features/jobs/data/datasources/job_remote_data_source.dart';
import 'features/jobs/data/repositories/job_repository_impl.dart';
import 'features/jobs/presentation/providers/candidate_jobs_provider.dart';
import 'features/notifications/data/datasources/notification_remote_data_source.dart';
import 'features/notifications/data/repositories/notification_repository_impl.dart';
import 'features/notifications/presentation/providers/notifications_provider.dart';
import 'features/offers/data/datasources/offer_remote_data_source.dart';
import 'features/offers/data/repositories/offer_repository_impl.dart';
import 'features/offers/presentation/providers/candidate_offers_provider.dart';
import 'features/profile/data/repositories/profile_repository_impl.dart';
import 'features/profile/presentation/providers/profile_provider.dart';
import 'l10n/generated/app_localizations.dart';

class Test2HireApp extends StatefulWidget {
  final AuthProvider? authProvider;
  final ProfileProvider? profileProvider;
  final CandidateJobsProvider? candidateJobsProvider;
  final CandidateApplicationsProvider? candidateApplicationsProvider;
  final CandidateExamsProvider? candidateExamsProvider;
  final CandidateInterviewsProvider? candidateInterviewsProvider;
  final CandidateOffersProvider? candidateOffersProvider;
  final NotificationsProvider? notificationsProvider;
  final CareerPageProvider? careerPageProvider;
  final AssessmentsHubProvider? assessmentsHubProvider;
  final CommunityProvider? communityProvider;

  const Test2HireApp({
    super.key,
    this.authProvider,
    this.profileProvider,
    this.candidateJobsProvider,
    this.candidateApplicationsProvider,
    this.candidateExamsProvider,
    this.candidateInterviewsProvider,
    this.candidateOffersProvider,
    this.notificationsProvider,
    this.careerPageProvider,
    this.assessmentsHubProvider,
    this.communityProvider,
  });

  @override
  State<Test2HireApp> createState() => _Test2HireAppState();
}

class _Test2HireAppState extends State<Test2HireApp> {
  final LocaleProvider _localeProvider = LocaleProvider();

  late final AuthProvider _authProvider;
  late final ProfileProvider _profileProvider;
  late final CandidateJobsProvider _candidateJobsProvider;
  late final CandidateApplicationsProvider _candidateApplicationsProvider;
  late final CandidateExamsProvider _candidateExamsProvider;
  late final CandidateInterviewsProvider _candidateInterviewsProvider;
  late final CandidateOffersProvider _candidateOffersProvider;
  late final NotificationsProvider _notificationsProvider;
  late final CareerPageProvider _careerPageProvider;
  late final AssessmentsHubProvider _assessmentsHubProvider;
  late final CommunityProvider _communityProvider;
  late final GoRouter _router;

  @override
  void initState() {
    super.initState();
    _authProvider = widget.authProvider ??
        AuthProvider(authRepository: AuthRepositoryImpl());
    _profileProvider = widget.profileProvider ??
        ProfileProvider(profileRepository: ProfileRepositoryImpl());

    final jobRepo =
        JobRepositoryImpl(remoteDataSource: JobRemoteDataSourceImpl());
    _candidateJobsProvider = widget.candidateJobsProvider ??
        CandidateJobsProvider(jobRepository: jobRepo);

    final appRepo = ApplicationRepositoryImpl(
        remoteDataSource: ApplicationRemoteDataSourceImpl());
    _candidateApplicationsProvider = widget.candidateApplicationsProvider ??
        CandidateApplicationsProvider(repository: appRepo);

    final examRepo = ExamRepositoryImpl(
        remoteDataSource: ExamRemoteDataSourceImpl());
    _candidateExamsProvider = widget.candidateExamsProvider ??
        CandidateExamsProvider(repository: examRepo);

    final interviewRepo = InterviewRepositoryImpl(
        remoteDataSource: InterviewRemoteDataSourceImpl());
    _candidateInterviewsProvider = widget.candidateInterviewsProvider ??
        CandidateInterviewsProvider(repository: interviewRepo);

    final offerRepo = OfferRepositoryImpl(
        remoteDataSource: OfferRemoteDataSourceImpl());
    _candidateOffersProvider = widget.candidateOffersProvider ??
        CandidateOffersProvider(repository: offerRepo);

    final notificationRepo = NotificationRepositoryImpl(
        remoteDataSource: NotificationRemoteDataSourceImpl());
    _notificationsProvider = widget.notificationsProvider ??
        NotificationsProvider(repository: notificationRepo);

    final careerPageRepo = CareerPageRepositoryImpl(
        remoteDataSource: CareerPageRemoteDataSourceImpl());
    _careerPageProvider = widget.careerPageProvider ??
        CareerPageProvider(repository: careerPageRepo);

    final assessmentsHubRepo = AssessmentsHubRepositoryImpl(
        remoteDataSource: AssessmentsRemoteDataSourceImpl());
    _assessmentsHubProvider = widget.assessmentsHubProvider ??
        AssessmentsHubProvider(repository: assessmentsHubRepo);

    _communityProvider = widget.communityProvider ?? CommunityProvider();

    _router = AppRoutes.createRouter(_authProvider);
  }

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        ChangeNotifierProvider<LocaleProvider>.value(value: _localeProvider),
        ChangeNotifierProvider<AuthProvider>.value(value: _authProvider),
        ChangeNotifierProvider<ProfileProvider>.value(value: _profileProvider),
        ChangeNotifierProvider<CandidateJobsProvider>.value(
            value: _candidateJobsProvider),
        ChangeNotifierProvider<CandidateApplicationsProvider>.value(
            value: _candidateApplicationsProvider),
        ChangeNotifierProvider<CandidateExamsProvider>.value(
            value: _candidateExamsProvider),
        ChangeNotifierProvider<CandidateInterviewsProvider>.value(
            value: _candidateInterviewsProvider),
        ChangeNotifierProvider<CandidateOffersProvider>.value(
            value: _candidateOffersProvider),
        ChangeNotifierProvider<NotificationsProvider>.value(
            value: _notificationsProvider),
        ChangeNotifierProvider<CareerPageProvider>.value(
            value: _careerPageProvider),
        ChangeNotifierProvider<AssessmentsHubProvider>.value(
            value: _assessmentsHubProvider),
        ChangeNotifierProvider<CommunityProvider>.value(
            value: _communityProvider),
      ],
      child: Selector<LocaleProvider, Locale>(
        selector: (_, localeProv) => localeProv.locale,
        builder: (context, locale, _) {
          return MaterialApp.router(
            locale: locale,
            title: AppStrings.appName,
            debugShowCheckedModeBanner: false,
            theme: AppTheme.lightTheme,
            darkTheme: AppTheme.darkTheme,
            themeMode: ThemeMode.light,
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
              GlobalCupertinoLocalizations.delegate,
            ],
            supportedLocales: AppLocalizations.supportedLocales,
            routerConfig: _router,
          );
        },
      ),
    );
  }
}
